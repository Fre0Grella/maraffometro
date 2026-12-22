/** Stands in for `cloudflare:workers` in the tests, which run on Node. */
export class DurableObject<Env = unknown> {
  constructor(
    protected readonly ctx: DurableObjectState,
    protected readonly env: Env,
  ) {}
}
