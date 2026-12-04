# Compute plan (shared GPU stages)

Status: rough plan, 4 Dec 2026. Tempo Flow shares one GPU plan with Amit's other product. The full numbers live in that product's private wiki ("Compute stages and rough numbers").

Labels:
- **EXTRAPOLATED**: an estimate.
- **UNKNOWN**: not confirmed.

## Stages

1. **APIs.** Tempo Flow runs on hosted APIs now (runtime text model: GLM 5.3 Flash).
2. **First rented unit:** 2 B200 GPUs on one host, shared across products. It starts once paying users cover it.
3. **Production unit:** 4 B200 GPUs on one host, plus 1 GPU for media. Grow in steps of 2 or 4 GPUs. Spill peaks to APIs.
4. **Own hardware.** Buy when 3 months of gross profit cover the hardware plus a year of hosting.

## Rough prices (checked 4 Dec 2026)

- **Beam on-demand:** B200 $11.33 per GPU-hour, B300 $14.79.
- **Market 1-year reserved median:** B200 about $4.68 per GPU-hour, about $3,400 a month always on.
- **Smallest useful unit:** 2 B200s on one host. About $6,800 a month reserved, or about $16,500 on demand (EXTRAPOLATED).

## Tempo-specific

- Tempo's $20 and $50 plans differ by how much voice the user gets. Voice is the most expensive part.
- Hypothesis: a small voice agent on a rented GPU could cut that cost. Whether it does, and by how much, is UNKNOWN until the load test measures it.
- Tempo's cost per user and its share of the shared GPUs: UNKNOWN. Measure them in the Beam load test.

## Open

- The Beam load test, and the cold start after 24 hours stopped.
- Voice cost per user per hour.
