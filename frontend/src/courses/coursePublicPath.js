/** Routes the site actually renders. A new course code has no public page yet. */
const PUBLIC_PAGES = {
  'real-historia-bitcoin': '/cursos/real-historia-bitcoin',
  'crowdfunded-investigations': '/knowledge_path/funding',
};

export const coursePublicPath = (course) => {
  if (!course?.code) return '';
  return PUBLIC_PAGES[course.code] || '';
};
