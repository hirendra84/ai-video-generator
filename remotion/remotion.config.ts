import { Config } from "@remotion/cli/config";

Config.setVideoImageFormat("jpeg");
Config.setOverwriteOutput(true);
// This VM has no GPU: "swangle" (SwiftShader) is required for @remotion/three WebGL stills/renders
Config.setChromiumOpenGlRenderer("swangle");
