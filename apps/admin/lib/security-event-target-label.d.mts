export declare function securityEventTargetLabel(event: {
  objectType: string;
  action: string;
  result: string;
  targetRef: string | null;
  indicators?: Record<string, unknown> | null;
}): string;
