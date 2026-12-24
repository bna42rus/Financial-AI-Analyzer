/** Closed non-serving staged configuration contracts; these do not issue runtime rights. */
import {nativeSharedMonthlyAiCostVersion} from './analyzer-native-shared-monthly-cost.ts';
import {proposalRegistryPinnedDigest} from './analyzer-recognition-proposal-registry.ts';
import {pinnedConsumersDigest} from './analyzer-recognition-exact-output-registry.ts';
import {freezeRecognitionValue} from './analyzer-recognition-wire.ts';
export const stagedPreparationVersion='cashneuro-staging-profile-preparation/1';
export const stagedProfileSpecs=freezeRecognitionValue({
 proposal:{profile:'registry_proposal_v2',registry:proposalRegistryPinnedDigest,source:'fresh_user_stated_roles_only',
  disclosure:'closed_registry_roles_and_units_no_original_no_literals/1',transport:'no_live_sender',maxWeakCalls:1,preflightCalls:0,
  budget:nativeSharedMonthlyAiCostVersion,output:'typed_proposal_only_server_rebind',fallback:'deny_unproved'},
 reference:{profile:'typed_exact_ref_v2',registry:pinnedConsumersDigest,source:'fresh_user_stated_two_sections_one_edge',
  disclosure:'none',transport:'none',maxWeakCalls:0,preflightCalls:0,budget:'none',output:'verified_native_money_terminal_only',fallback:'deny_unproved'},
} as const);
export type StageProfileSpec=typeof stagedProfileSpecs[keyof typeof stagedProfileSpecs];
