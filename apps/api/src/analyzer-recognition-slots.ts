export type RegistrySlot = Readonly<{
  type?: string;
  anyOf?: readonly RegistrySlot[];
  items?: RegistrySlot;
  fields?: Readonly<Record<string, { key: string; schema: RegistrySlot; index?: number }>>;
  required?: readonly string[];
  runtimeType?: string;
  runtimeConstraints?: Readonly<Record<string, unknown>>;
  unit?: string;
  role?: string;
  cadence?: string;
  values?: readonly string[];
  unitFromSibling?: string;
}>;

type SlotLayout = Readonly<{
  key: string;
  members: readonly Readonly<{ name: string; index?: number; schema: RegistrySlot }>[];
  required: boolean;
  indexed: boolean;
}>;
const index = new WeakMap<RegistrySlot, readonly SlotLayout[]>();

/** Exact canonical-to-legacy layout shared by projection and the executable codec. */
export function recognitionSlotLayout(slot: RegistrySlot): readonly SlotLayout[] {
  const cached = index.get(slot);
  if (cached) return cached;
  const groups = new Map<string, { name: string; index?: number; schema: RegistrySlot }[]>();
  for (const [name, { key, index, schema }] of Object.entries(slot.fields ?? {})) {
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push({ name, index, schema });
  }
  const layout = Object.freeze([...groups].map(([key, members]) => {
    const requiredCount = members.filter(field => slot.required?.includes(field.name)).length;
    const required = requiredCount === members.length;
    const indexed = members.some(field => field.index !== undefined);
    if (!indexed) {
      if (members.length !== 1) throw new Error('ANALYZER_REGISTRY_DUPLICATE_SLOT');
    } else {
      members.sort((a, b) => (a.index ?? -1) - (b.index ?? -1));
      if (members.some((field, index) => field.index !== index) || (requiredCount && !required)) {
        throw new Error('ANALYZER_REGISTRY_INVALID_INDEXED_SLOT');
      }
    }
    return Object.freeze({ key, members: Object.freeze(members.map(member => Object.freeze(member))), required, indexed });
  }));
  index.set(slot, layout);
  return layout;
}
