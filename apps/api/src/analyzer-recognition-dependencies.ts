import type { RecognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
export type { RecognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';

export function blockRecognitionConsumers(
  consumers: ReadonlyMap<string, ReadonlySet<string>>,
  roots: Iterable<string>,
  budget: RecognitionWorkBudget,
): Set<string> {
  const blocked = new Set(roots);
  for (const id of blocked) {
    for (const consumer of consumers.get(id) ?? []) {
      budget.tick();
      blocked.add(consumer);
    }
  }
  return blocked;
}

/**
 * Topological admission of one graph. Kahn's residual set contains cycles
 * and their consumers, including self-loops. Visible independent roots keep
 * their entire ancestry, while hidden unused producers are pruned.
 */
export function admitRecognitionDependencies(
  nodes: readonly { id: string; visible: boolean; blocked?: boolean }[],
  bindings: readonly { producer: string; consumer: string }[],
  budget: RecognitionWorkBudget,
) {
  const by = new Map(nodes.map(node => [node.id, { node, previous: new Set<string>(), next: new Set<string>() }]));
  if (by.size !== nodes.length) throw new TypeError('ANALYZER_GRAPH_DUPLICATE_ID');
  for (const edge of bindings) {
    budget.tick();
    const producer = by.get(edge.producer), consumer = by.get(edge.consumer);
    if (!producer || !consumer) throw new TypeError('ANALYZER_GRAPH_INVALID_EDGE');
    producer.next.add(edge.consumer);
    consumer.previous.add(edge.producer);
  }
  const next = new Map([...by].map(([id, entry]) => [id, entry.next]));
  const blocked = blockRecognitionConsumers(next, nodes.filter(node => node.blocked).map(node => node.id), budget);
  const counts = new Map([...by].filter(([id]) => !blocked.has(id)).map(([id, entry]) => [id, entry.previous.size]));
  const ranks = new Map(nodes.map((node, i) => [node.id, i]));
  const ready = [...counts].filter(([, count]) => count === 0).map(([id]) => ranks.get(id)!);
  function addReady(rank: number) {
    let index = ready.length;
    ready.push(rank);
    while (index) {
      budget.tick();
      const parent = Math.floor((index - 1) / 2);
      if (ready[parent]! <= rank) break;
      ready[index] = ready[parent]!;
      index = parent;
    }
    ready[index] = rank;
  }
  function takeReady(): string {
    const first = ready[0]!, last = ready.pop()!;
    if (ready.length) {
      let index = 0;
      while (index * 2 + 1 < ready.length) {
        budget.tick();
        const left = index * 2 + 1, right = left + 1;
        const child = right < ready.length && ready[right]! < ready[left]! ? right : left;
        if (ready[child]! >= last) break;
        ready[index] = ready[child]!;
        index = child;
      }
      ready[index] = last;
    }
    return nodes[first]!.id;
  }
  const order: string[] = [];
  while (ready.length) {
    budget.tick();
    const id = takeReady();
    order.push(id);
    counts.delete(id);
    for (const consumer of next.get(id)!) {
      budget.tick();
      const count = counts.get(consumer);
      if (count === undefined) continue;
      counts.set(consumer, count - 1);
      if (count === 1) addReady(ranks.get(consumer)!);
    }
  }
  for (const id of counts.keys()) blocked.add(id);
  const keep = new Set(nodes.filter(node => node.visible && !blocked.has(node.id)).map(node => node.id));
  for (const id of keep) {
    for (const parent of by.get(id)!.previous) {
      budget.tick();
      keep.add(parent);
    }
  }
  return {
    order: order.filter(id => keep.has(id)),
    blocked: nodes.filter(node => blocked.has(node.id)).map(node => node.id),
    pruned: nodes.filter(node => !blocked.has(node.id) && !keep.has(node.id)).map(node => node.id),
  };
}
