import { Body, Controller, HttpCode, Param, Post } from "@nestjs/common";
import type { AuthPrincipal } from "@carepoint/identity";
import { CurrentPrincipal, RequirePermissions } from "../../security/api-security.module";
import { parseProfessionalDecisionBody } from "./dto/professional-decision.dto";
import { ProfessionalDecisionReadService } from "./professional-decision-read.service";
import { ProfessionalDecisionService } from "./professional-decision.service";

/** POST /api/v1/provider/appointments/:appointmentId/decision
 * Requires a valid bearer token and provider permission. The transaction
 * rechecks current ownership, role, active provider status, and service match.
 * The same idempotency key and payload returns HTTP 200 with replayed=true.
 */
@Controller("provider/appointments")
export class ProfessionalDecisionController {
  constructor(private readonly decisions: ProfessionalDecisionService, private readonly decisionReads: ProfessionalDecisionReadService) {}

  @RequirePermissions("PROVIDER_MANAGE_AVAILABILITY")
  @Post(":appointmentId/decision")
  @HttpCode(200)
  async decide(
    @CurrentPrincipal() principal: AuthPrincipal,
    @Param("appointmentId") appointmentId: string,
    @Body() body: unknown,
  ) {
    const result = await this.decisions.decideAppointment(appointmentId, principal, parseProfessionalDecisionBody(body));
    const readback = await this.decisionReads.decisionReadback(appointmentId);
    return { ...result, ...readback };
  }
}
