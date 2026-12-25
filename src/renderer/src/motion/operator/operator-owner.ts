/** One operator-only owner replaces the former whole-content choreography. Other windows keep their API. */
interface OperatorOwner {
  leave: (node: HTMLElement, kind: string) => void;
}
let current: OperatorOwner | null = null;
export const operatorMotionOwned = (): boolean => current !== null;
export function ownOperatorMotion(owner: OperatorOwner): () => void {
  if (current) throw new Error('Operator motion already has an owner');
  current = owner;
  return () => {
    if (current === owner) current = null;
  };
}
export function leaveOperatorPaint(node: Element | null, kind: string): boolean {
  if (!current) return false;
  if (node instanceof HTMLElement) current.leave(node, kind);
  return true;
}
