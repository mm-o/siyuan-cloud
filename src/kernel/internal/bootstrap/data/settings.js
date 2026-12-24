import { OPENLIST_VERSION } from "../../conf/const.js";
import {
  SETTING_FLAG,
  SETTING_GROUP,
} from "../../model/setting.js";

export const defaultSettings = () => ({
  site_title: "Siyuan Cloud",
  version: OPENLIST_VERSION,
  text_types: "txt,htm,html,xml,java,properties,sql,js,md,json,conf,ini,vue,php,py,bat,gitignore,yml,go,sh,c,cpp,h,hpp,tsx,vtt,srt,ass,rs,lrc,strm",
  audio_types: "mp3,flac,ogg,m4a,wav,opus,wma",
  video_types: "mp4,mkv,avi,mov,rmvb,webm,flv,m3u8",
  image_types: "jpg,tiff,jpeg,png,gif,bmp,svg,ico,swf,webp,avif",
  proxy_types: "m3u8,url",
  proxy_ignore_headers: "authorization,referer",
  external_previews: "{}",
  non_efs_zip_encoding: "IBM437",
  hide_files: "",
  search_index: "none",
  ignore_paths: "",
  max_index_depth: "20",
  s3_access_key_id: "",
  s3_secret_access_key: "",
  s3_buckets: "[]",
});

export const settingMeta = {
  version: { group: SETTING_GROUP.SITE, flag: SETTING_FLAG.READONLY },
  site_title: { group: SETTING_GROUP.SITE },
  text_types: { type: "text", group: SETTING_GROUP.PREVIEW, flag: SETTING_FLAG.PRIVATE },
  audio_types: { type: "text", group: SETTING_GROUP.PREVIEW, flag: SETTING_FLAG.PRIVATE },
  video_types: { type: "text", group: SETTING_GROUP.PREVIEW, flag: SETTING_FLAG.PRIVATE },
  image_types: { type: "text", group: SETTING_GROUP.PREVIEW, flag: SETTING_FLAG.PRIVATE },
  proxy_types: { type: "text", group: SETTING_GROUP.PREVIEW, flag: SETTING_FLAG.PRIVATE },
  proxy_ignore_headers: { type: "text", group: SETTING_GROUP.PREVIEW, flag: SETTING_FLAG.PRIVATE },
  external_previews: { type: "text", group: SETTING_GROUP.PREVIEW },
  non_efs_zip_encoding: { group: SETTING_GROUP.PREVIEW },
  hide_files: { type: "text", group: SETTING_GROUP.GLOBAL },
  search_index: { type: "select", options: "none,bleve", group: SETTING_GROUP.INDEX, flag: SETTING_FLAG.PRIVATE },
  ignore_paths: { type: "text", group: SETTING_GROUP.INDEX, flag: SETTING_FLAG.PRIVATE, help: "one path per line" },
  max_index_depth: { type: "number", group: SETTING_GROUP.INDEX, flag: SETTING_FLAG.PRIVATE, help: "max depth of index" },
  s3_access_key_id: { group: SETTING_GROUP.S3, flag: SETTING_FLAG.PRIVATE },
  s3_secret_access_key: { group: SETTING_GROUP.S3, flag: SETTING_FLAG.PRIVATE },
  s3_buckets: { group: SETTING_GROUP.S3, flag: SETTING_FLAG.PRIVATE },
};
