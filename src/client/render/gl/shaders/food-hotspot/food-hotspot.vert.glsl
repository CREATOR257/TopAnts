#version 300 es
precision highp float;

layout(location = 0) in vec2 aPos;
layout(location = 1) in vec4 aInstance;
uniform mat3 uCamera;
uniform float uIconRadius;
uniform float uRangeRadius;
uniform float uPixelWidth;
uniform float uFocus;
uniform bool uShowRanges;
out vec2 vOffset;
flat out float vKind;
flat out float vRange;

void main() {
  vRange = (uShowRanges || aInstance.w == uFocus) ? 1.0 : 0.0;
  float radius = max(uIconRadius + uPixelWidth, vRange * (uRangeRadius + 2.0 * uPixelWidth));
  vOffset = (aPos * 2.0 - 1.0) * radius;
  vKind = aInstance.z;
  vec3 clip = uCamera * vec3(aInstance.xy + vOffset, 1.0);
  gl_Position = vec4(clip.xy, 0.0, 1.0);
}
