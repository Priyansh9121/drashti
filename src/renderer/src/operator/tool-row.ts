/*
 * One row of a tool's list under LIVE (alpha.28 UI pass, ui29 audit X2 and O4): a message, a timer, a chat person, each
 * its own small card on the look's own corner (radius-md, which every Layout sets). The inset and list cards are
 * ui/cards.ts's (P6's). A row holding a show control is marked data-tool-row, and its Layout draws its pointed-at state
 * in colour alone, at once (tools/layout-tools.css); a row with none is a d-row (P0's).
 */
export const TOOL_ROW = 'rounded-md border border-line bg-panel-2';
