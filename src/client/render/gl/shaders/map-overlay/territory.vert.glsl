#version 300 es
precision highp float;
precision highp int;

layout(location = 0) in vec2 aPos;
layout(location = 1) in vec3 aTileOwner;
layout(location = 2) in vec2 aWeights;

uniform mat3 uCamera;
uniform int uTransitionPass;

out vec2 vWorldPos;
flat out uint vOwner;
flat out vec2 vWeights;

void main() {
  vec2 world = uTransitionPass == 1 ? aTileOwner.xy + aPos : aPos;
  vec3 clip = uCamera * vec3(world, 1.0);
  gl_Position = vec4(clip.xy, 0.0, 1.0);
  vWorldPos = world;
  vOwner = uint(aTileOwner.z);
  vWeights = aWeights;
}
