import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

// Dependency-free, deliberately narrow source-drift gate, NOT Nest/HTTP/Prisma
// execution. Fails closed on unsupported rewrites; review this gate with them.
export function updateUnitSource(service) {
  const match = service.match(/  async updateUnit\([^\n]*\) \{([\s\S]*?)\n  \}\n\n  async setUnitActive\(/);
  if (!match) throw new Error("updateUnit source boundary missing");
  return match[1];
}

export function validateUnitStatusContract({ service, controller }) {
  const require = (condition, message) => { if (!condition) throw new Error(message); };
  const body = updateUnitSource(service);
  const dto = service.match(/export interface UpdateUnitInput \{([^}]+)\}/)?.[1];
  require(dto && !/\bactive\s*\??\s*:/.test(dto), "generic DTO must not accept active");
  require(!/\b(?:input|details)\.active\b|\bactive\s*:/.test(body), "generic projection must not write active");
  // Match executable initial statements, not a stray comment/string elsewhere.
  // Guards must be unconditional and before even the unit-code normalization.
  require(/^\s*const details = input \?\? \{\};\s*if \(typeof details !== "object" \|\| Array\.isArray\(details\)\) \{\s*throw new BadRequestException\("[^"\n]+"\);\s*\}\s*if \(Object\.prototype\.hasOwnProperty\.call\(details, "active"\)\) \{\s*throw new BadRequestException\("[^"\n]*\/status[^"\n]*"\);\s*\}\s*const unitCode = normalizeUnitCode\(code\);/.test(body),
    "generic shape/own-active rejection must precede lookup/write and direct callers to /status");
  require(/const nextDimension = details\.dimension === undefined \? current\.dimension : this\.dimension\(details\.dimension\);/.test(body), "metadata dimension handling missing");
  require(/\.\.\.\(details\.dimension !== undefined \? \{ dimension: nextDimension \} : \{\}\)/.test(body), "metadata dimension projection missing");
  require(/\.\.\.\(details\.labels !== undefined \? \{ labels: this\.labels\(details\.labels, "labels"\)/.test(body), "metadata labels projection missing");
  require(/if \(conversionCount > 0\) throw new ConflictException/.test(body), "dimension conversion conflict missing");

  const status = service.match(/  async setUnitActive\([^\n]*\) \{([\s\S]*?)\n  \}\n\n  async createConversion\(/)?.[1];
  require(status && /if \(!active\) \{/.test(status) && /where: \{ status: "ACTIVE" \}/.test(status), "status must guard ACTIVE versions");
  require(/version\.canonicalUnitCode === unitCode \|\|\s*\(Array\.isArray\(version\.allowedUnitCodes\) && version\.allowedUnitCodes\.includes\(unitCode\)\)/.test(status), "status canonical/allowed guard missing");
  require(!/observationType\s*:|metric\.active|observationType\.active/.test(status), "status guard must not filter inactive parent metrics");
  require(/if \(inUse\) throw new ConflictException/.test(status) && status.indexOf("if (inUse)") < status.indexOf("measurementUnit.update"), "status conflict must precede write");
  require(/data: \{ active \}/.test(status), "dedicated status write missing");
  require(/@RequirePermissions\("CATALOG_MANAGE"\)\s*@Patch\("units\/:code"\)[\s\S]*?return this\.observations\.updateUnit\(principal, code, body \?\? \{\}\);/.test(controller), "generic controller permission/normalization missing");
  require(/@RequirePermissions\("CATALOG_MANAGE"\)\s*@Patch\("units\/:code\/status"\)\s*setUnitActive[^\n]*\{\s*if \(typeof body\?\.active !== "boolean"\) throw new BadRequestException\("active must be a boolean\."\);\s*return this\.observations\.setUnitActive\(principal, code, body\.active\);/.test(controller), "status controller permission/strict boolean contract missing");
  return { sourceOnly: true, nestRuntimeExecuted: false };
}

export function readUnitSources() {
  const read = (name) => readFileSync(new URL("../services/api/src/modules/observation/" + name, import.meta.url), "utf8");
  return { service: read("observation.service.ts"), controller: read("observation.module.ts") };
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    validateUnitStatusContract(readUnitSources());
    console.log("ADM02_SOURCE_CONTRACT_PASS sourceOnly=true nestRuntimeExecuted=false");
  } catch (error) {
    console.error("ADM02_SOURCE_CONTRACT_ERROR: " + error.message);
    process.exitCode = 1;
  }
}
