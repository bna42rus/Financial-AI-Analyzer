export const cloudOssModel='openai/gpt-oss-120b';

export const deepSeekStrongPilotProfile=Object.freeze({
  version:'cashneuro-deepseek-v4-pro-synthetic/1',
  provider:'cloud',
  model:'deepseek-ai/DeepSeek-V4-Pro',
  hosting:'cloud_ru_internal',
  dataClass:'synthetic_only',
  contextTokens:1048576,
  maxRequestBytes:65536,
  inputTokens:73728,
  outputTokens:4096,
  timeoutMs:90000,
  price:Object.freeze({version:'cloud-internal-261203-deepseek-v4-pro',currency:'RUB',inputRubPerMillion:'183',outputRubPerMillion:'732'}),
} as const);
