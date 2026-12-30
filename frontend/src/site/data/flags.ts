/**
 * One switch per consolidated feature. Each is on unless its variable is exactly "false",
 * so a single feature can be turned off with a rebuild (see WP02_DEPLOYMENT_AND_ROLLBACK.md).
 */
const on = (value: string | undefined) => value !== "false";

export const FLAGS = {
  shortlist: on(import.meta.env.VITE_FEATURE_SHORTLIST),
  visitPrep: on(import.meta.env.VITE_FEATURE_VISIT_PREP),
  meetingRooms: on(import.meta.env.VITE_FEATURE_MEETING_ROOMS),
  teamFit: on(import.meta.env.VITE_FEATURE_TEAM_FIT),
  photoGallery: on(import.meta.env.VITE_FEATURE_PHOTO_GALLERY),
  responsiveImages: on(import.meta.env.VITE_FEATURE_RESPONSIVE_IMAGES),
  finder: on(import.meta.env.VITE_FEATURE_FINDER),
};
