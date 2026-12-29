'use strict';

// The layout every customer text uses: one blank line between sections. A
// section is a line, or an array of lines that belong together (a link goes on
// its own line). Anything empty is left out, so there is never a gap for
// something missing. Same as the Operator app's src/lib/textSections.js.
function textSections(sections) {
  return sections
    .map((s) => (Array.isArray(s) ? s : [s]).map((l) => (l || '').trim()).filter(Boolean).join('\n'))
    .filter(Boolean)
    .join('\n\n');
}

module.exports = { textSections };
