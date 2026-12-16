// Build once per filtered result, not once for each of the 42 calendar cells.
export function indexPredictionsByDay<T extends { predicted: string }>(
  items: readonly T[],
) {
  const days = new Map<string, T[]>();
  for (const item of items) {
    const group = days.get(item.predicted);
    if (group) group.push(item);
    else days.set(item.predicted, [item]);
  }
  return days;
}
