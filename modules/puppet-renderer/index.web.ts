// Web preview only: the video engine is Android-native, so on web these calls explain that.
const unsupported = () => Promise.reject(new Error('Video rendering runs on Android only.'));

const PuppetRenderer = {
  renderVideo: unsupported,
  cancel() {},
  removeBackground: unsupported,
  drawCritter: unsupported,
  listVoices: () => Promise.resolve([]),
  addListener: () => ({ remove() {} }),
};

export default PuppetRenderer;
