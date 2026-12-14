// Web preview only: the video engine is Android-native, so on web these calls explain that.
const unsupported = () => Promise.reject(new Error('Video making runs in the Android app.'));

const PuppetRenderer = {
  renderVideo: unsupported,
  renderClips: unsupported,
  cancel() {},
  removeBackground: unsupported,
  drawCritter: unsupported,
  listVoices: () => Promise.resolve([]),
  frameAt: unsupported,
  duration: () => Promise.resolve(0),
  makeThumbnail: unsupported,
  isInstalled: () => false,
  shareVideo: () => 'not_installed',
  askNotifications() {},
  addListener: () => ({ remove() {} }),
};

export default PuppetRenderer;
