import {
  BadRequestException,
  CanActivate,
  createParamDecorator,
  ExecutionContext,
  ForbiddenException,
  Global,
  Injectable,
  Module,
  Optional,
  SetMetadata,
  UnauthorizedException,
} from "@nestjs/common";
import { APP_FILTER, APP_GUARD, Reflector } from "@nestjs/core";
import { principalHasAnyPermission, type AuthPrincipal, type Permission } from "@carepoint/identity";
import { DatabaseAuditService } from "../infrastructure/audit/audit.service";
import { PrismaKnownRequestFilter } from "../infrastructure/prisma/prisma-conflict.filter";
import { PrismaModule } from "../infrastructure/prisma/prisma.module";
import { isolatedSyntheticPrivatePilotActive } from "../infrastructure/release/private-pilot-infrastructure-profile";
import { MfaEnvelopeService } from "../infrastructure/security/mfa-envelope.service";
import { PersistentAuthService } from "./persistent-auth.service";
import { ProviderOperationalCredentialService } from "./provider-operational-credential.service";
import { SmartConfigurationService } from "./smart-configuration.service";
import { SmartTokenService, type SmartAccessContext, type SmartFhirInteraction, type SmartFhirRequirement } from "./smart-token.service";

const PUBLIC_ROUTE = "carepoint:public-route";
const REQUIRED_PERMISSIONS = "carepoint:required-permissions";
const SMART_FHIR_ACCESS = "carepoint:smart-fhir-access";
const SMART_SYSTEM_FHIR_OPERATION = "carepoint:smart-system-fhir-operation";
const FHIR_OBSERVATION_SEARCH = "carepoint:fhir-observation-search";

/** Resolve the exact Observation search branch before role/credential checks. */
function observationSearchPermissions(request: { url?: string; originalUrl?: string; query?: Record<string, unknown> }): Permission[] {
  const source = request.originalUrl ?? request.url ?? "";
  const params = new URL(source, "http://carepoint.invalid").searchParams;
  const selectors = ["encounter", "based-on"] as const;
  // Reject encoded aliases, duplicates and bracketed values (different Express parsers).
  for (const [key] of params) {
    if (/^(encounter|based-on)\[/.test(key)) throw new BadRequestException("Invalid FHIR Observation selector.");
  }
  const present = selectors.filter((key) => params.has(key));
  const key = present[0];
  if (present.length !== 1 || !key || params.getAll(key).length !== 1) {
    throw new BadRequestException("FHIR Observation search requires exactly one selector.");
  }
  const value = params.get(key);
  if (typeof value !== "string" || typeof request.query?.[key] !== "string" || request.query[key] !== value) {
    throw new BadRequestException("Invalid FHIR Observation selector value.");
  }
  const prefix = key === "encounter" ? "Encounter/" : "ServiceRequest/";
  const id = value.startsWith(prefix) ? value.slice(prefix.length) : value;
  if (!/^[A-Za-z0-9.-]{1,64}$/.test(id)) throw new BadRequestException("Invalid FHIR Observation reference.");
  return key === "encounter"
    ? ["PATIENT_READ_CLINICAL_RECORD", "CLINICAL_RECORD_READ"]
    : ["PATIENT_READ_CLINICAL_ORDERS", "CLINICAL_ORDER_READ"];
}


export function smartSecurityRuntimeEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return !isolatedSyntheticPrivatePilotActive(env);
}

const smartSecurityEnabled = smartSecurityRuntimeEnabled(process.env);
const smartSecurityProviders = smartSecurityEnabled ? [SmartConfigurationService, SmartTokenService] : [];

export const Public = () => SetMetadata(PUBLIC_ROUTE, true);
export const RequirePermissions = (...permissions: Permission[]) => SetMetadata(REQUIRED_PERMISSIONS, permissions);
export const RequireSmartFhirAccess = (resourceType: string, interaction: SmartFhirInteraction) =>
  SetMetadata(SMART_FHIR_ACCESS, { resourceType, interaction } satisfies SmartFhirRequirement);
export const RequireSmartSystemFhirOperation = (operation: string) => SetMetadata(SMART_SYSTEM_FHIR_OPERATION, operation);
export const RequireFhirObservationSearchAccess = () => SetMetadata(FHIR_OBSERVATION_SEARCH, true);

export const CurrentPrincipal = createParamDecorator((_data: unknown, context: ExecutionContext): AuthPrincipal => {
  const request = context.switchToHttp().getRequest<{ principal?: AuthPrincipal }>();
  if (!request.principal) throw new UnauthorizedException("Authentication context is missing.");
  return request.principal;
});

export const CurrentSmartContext = createParamDecorator((_data: unknown, context: ExecutionContext): SmartAccessContext | null => {
  const request = context.switchToHttp().getRequest<{ smartContext?: SmartAccessContext }>();
  return request.smartContext ?? null;
});

@Injectable()
class ApiAccessGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly auth: PersistentAuthService,
    private readonly audit: DatabaseAuditService,
    private readonly providerCredentials: ProviderOperationalCredentialService,
    @Optional() private readonly smart?: SmartTokenService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(PUBLIC_ROUTE, [context.getHandler(), context.getClass()]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<{
      headers: { authorization?: string };
      principal?: AuthPrincipal;
      smartContext?: SmartAccessContext;
      method?: string;
      url?: string;
      originalUrl?: string;
      query?: Record<string, unknown>;
    }>();
    const header = request.headers.authorization;
    if (!header?.startsWith("Bearer ")) throw new UnauthorizedException("Bearer access token is required.");

    const token = header.slice("Bearer ".length).trim();
    if (!token) throw new UnauthorizedException("Bearer access token is required.");

    let principal: AuthPrincipal;
    let smartContext: SmartAccessContext | null = null;
    try {
      principal = await this.auth.validateAccessToken(token);
    } catch (error) {
      if (!(error instanceof UnauthorizedException)) throw error;
      if (!this.smart) throw error;
      smartContext = await this.smart.validateAccessToken(token);
      principal = smartContext.principal;
      request.smartContext = smartContext;
    }
    request.principal = principal;

    const requiresObservationSearch = this.reflector.getAllAndOverride<boolean>(FHIR_OBSERVATION_SEARCH,
      [context.getHandler(), context.getClass()]);
    const branchPermissions = requiresObservationSearch ? observationSearchPermissions(request) : null;

    const requirement = this.reflector.getAllAndOverride<SmartFhirRequirement>(SMART_FHIR_ACCESS, [context.getHandler(), context.getClass()]);
    const systemOperation = this.reflector.getAllAndOverride<string>(SMART_SYSTEM_FHIR_OPERATION, [context.getHandler(), context.getClass()]);

    if (systemOperation) {
      if (!smartContext) throw new ForbiddenException(`FHIR operation '${systemOperation}' requires SMART backend-services authentication.`);
      await this.smart!.assertSystemFhirOperation(smartContext, systemOperation, request.url ?? null);
    }

    if (smartContext) {
      if (!requirement && !systemOperation) return this.smart!.denyNonFhirRoute(smartContext, request.url ?? null);
      if (requirement) await this.smart!.assertFhirAccess(smartContext, requirement, request.url ?? null);
    }

    // A SMART FHIR read is authorized by its validated SMART scope. Native
    // sessions still require the route's ordinary role/credential permissions.
    // Observation search is the only SMART FHIR route whose selector-specific
    // native permission is checked as well as its resource scope. Other SMART
    // routes preserve their established scope-only semantics.
    const permissions = branchPermissions ?? (smartContext && requirement ? [] :
      (this.reflector.getAllAndOverride<Permission[]>(REQUIRED_PERMISSIONS, [context.getHandler(), context.getClass()]) ?? []));
    if (!principalHasAnyPermission(principal, permissions)) {
      await this.audit.write({
        actorId: principal.accountId,
        action: "AUTHORIZATION_DENIED",
        objectType: "API_ROUTE",
        objectId: request.url ?? null,
        result: "DENIED",
        metadata: {
          method: request.method ?? null,
          role: principal.role,
          requiredPermissions: permissions,
          smartClientId: smartContext?.clientId ?? null,
          smartAuthorizationType: smartContext?.authorizationType ?? null,
        },
      });
      throw new ForbiddenException("Authorization denied.");
    }

    await this.providerCredentials.assertAccess(principal, permissions, request.url ?? null);
    return true;
  }
}

@Global()
@Module({
  imports: [PrismaModule],
  providers: [
    DatabaseAuditService,
    MfaEnvelopeService,
    PersistentAuthService,
    ProviderOperationalCredentialService,
    ...smartSecurityProviders,
    { provide: APP_GUARD, useClass: ApiAccessGuard },
    { provide: APP_FILTER, useClass: PrismaKnownRequestFilter },
  ],
  exports: [
    DatabaseAuditService,
    MfaEnvelopeService,
    PersistentAuthService,
    ProviderOperationalCredentialService,
    ...smartSecurityProviders,
  ],
})
export class ApiSecurityModule {}
