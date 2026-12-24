import { basename, dirname, normalizePath } from "../model/path.js";

export const createVirtualFs = ({ getState, now }) => {
  const ensureDir = (path) => {
    const state = getState();
    const normalized = normalizePath(path);
    if (!state.entries[normalized]) {
      state.entries[normalized] = {
        name: basename(normalized),
        path: normalized,
        is_dir: true,
        size: 0,
        modified: now(),
        created: now(),
        children: [],
      };
    }
    const parentPath = dirname(normalized);
    const parent = state.entries[parentPath];
    if (parent && parent.is_dir && normalized !== "/" && !parent.children.includes(normalized)) {
      parent.children.push(normalized);
      parent.children.sort();
      parent.modified = now();
    }
    return state.entries[normalized];
  };

  return { ensureDir };
};
