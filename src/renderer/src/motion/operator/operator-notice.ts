/** Native notice hosts share one definition for observer discovery and arrival/exit classification. */
const HOSTS: readonly (readonly [attribute: string, value: string | null])[] = [
  ['data-notice', null],
  ['data-testid', 'operator-notice'],
  ['data-testid', 'undo-removal'],
];

export const OPERATOR_NOTICE_SELECTOR = HOSTS.map(([attribute, value]) =>
  value === null ? `[${attribute}]` : `[${attribute}="${value}"]`,
).join(', ');

export function operatorNoticeHost(node: Pick<Element, 'hasAttribute' | 'getAttribute'>): boolean {
  return HOSTS.some(([attribute, value]) =>
    value === null ? node.hasAttribute(attribute) : node.getAttribute(attribute) === value,
  );
}
