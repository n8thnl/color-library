// The library in memory and what is selected, shared by the UI modules.
//
// image:   { id, name, blob, origW, origH, w, h, created, group, tags, palettes, activePal }
//          origW × origH: the picture's own size; w × h: its working size (colors are read at this size)
//          group: a group id or null; tags: [string]
// palette: { id, alias, hidden?, colors: [color] }
// color:   { id, r, g, b, u, v, hidden?, area? }
//          u, v: where it was picked, 0–1 across the image (null for colors added by hand)
//          hidden: its dot is left off the image (the color stays in the palette)
//          area: for a color averaged from a lasso, its outline as [u0, v0, u1, v1, …]
export const S = {
  images: [],
  groups: [],             // [{ id, name, collapsed }]
  current: null,          // the selected image
  tagFilter: new Set(), textFilter: '',
  highlighted: null,      // id of the color whose dot or row is hovered
  pulsing: null,          // id of the palette or color whose row is hovered: its picks pulse on the image
  sampleSize: 1,          // pixels averaged per click: 1, 3, 5 or 9 square
};

export const activePal = () => (S.current && S.current.palettes.find(p => p.id === S.current.activePal)) || null;

/** The image's group id if that group exists, else null (Ungrouped). */
export const groupOf = rec => (S.groups.some(g => g.id === rec.group) ? rec.group : null);
