// Business-facing icon aliases may be added here. The generated source remains host-managed.
const generated = require("./mt-icons.generated.js");

// 恢复此前已安装的本地受管图标映射（generated 映射被裁剪前的业务键）。
const aliases = {
  "tool.pitch": "/assets/mt-icons/tool-pitch.png",
  "tool.absolute": "/assets/mt-icons/tool-absolute.png",
  "tool.ear": "/assets/mt-icons/tool-ear.png",
  "tool.chord": "/assets/mt-icons/tool-chord.png",
  "tool.scale": "/assets/mt-icons/tool-scale.png",
  "tool.rhythm": "/assets/mt-icons/tool-rhythm.png",
  "tool.voice": "/assets/mt-icons/tool-voice.png",
  "tool.piano": "/assets/mt-icons/tool-piano.png",
  "nav.history": "/assets/mt-icons/nav-history.png",
  "brand.mic": "/assets/mt-icons/brand-mic.png",
  "tool.circle": "/assets/mt-icons/tool-circle.png",
  "tool.progression": "/assets/mt-icons/tool-progression.png",
  "tool.transpose": "/assets/mt-icons/tool-transpose.png",
  "tool.chorddict": "/assets/mt-icons/tool-chorddict.png",
  "tool.detector": "/assets/mt-icons/tool-detector.png",
  "action.export": "/assets/mt-icons/action-export.png"
};

module.exports = Object.assign({}, generated, aliases);
