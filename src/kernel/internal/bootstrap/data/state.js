import { defaultSettings } from "./settings.js";

export const defaultState = (now) => ({
  settings: defaultSettings(),
  storages: [],
  entries: {
    "/": {
      name: "",
      path: "/",
      is_dir: true,
      size: 0,
      modified: now(),
      created: now(),
      children: [],
    },
  },
  search_nodes: [],
});
