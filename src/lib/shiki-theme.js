// Code blocks in lessons use the same colours as the live editor
// (global.css: .kw purple, .ty green, .num amber, .cm quiet). Red stays for errors.
export const chiploreTheme = {
  name: 'chiplore',
  type: 'dark',
  colors: { 'editor.background': '#0D131C', 'editor.foreground': '#E7EAF0' },
  tokenColors: [
    { settings: { foreground: '#E7EAF0' } },
    { scope: ['comment', 'punctuation.definition.comment'], settings: { foreground: '#8A94A6', fontStyle: 'italic' } },
    { scope: ['keyword', 'storage', 'storage.type', 'storage.modifier', 'keyword.control', 'keyword.other'], settings: { foreground: '#C3A6FF' } },
    { scope: ['entity.name.type', 'support.type', 'entity.name.function', 'entity.name.tag'], settings: { foreground: '#62D6A2' } },
    { scope: ['constant.numeric', 'constant.language', 'constant.other'], settings: { foreground: '#F2B35A' } },
    { scope: ['string', 'string.quoted'], settings: { foreground: '#9DB8FF' } },
    { scope: ['keyword.operator', 'punctuation'], settings: { foreground: '#A9B2C1' } },
  ],
};
