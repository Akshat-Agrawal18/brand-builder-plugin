// LinkedIn is posted by hand. Its API needs a developer app tied to a company Page, so this
// plugin never signs in: it writes the text and files, and the person pastes them in.
export default {
  id: 'linkedin',
  label: 'LinkedIn',
  manual: true,
  keys: [],
  compose: () => 'https://www.linkedin.com/feed/',
  can: { analytics: false, comments: false, reply: false },
};
