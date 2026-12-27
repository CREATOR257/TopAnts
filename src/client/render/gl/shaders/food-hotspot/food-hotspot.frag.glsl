#version 300 es
precision highp float;

in vec2 vOffset;
flat in float vKind;
flat in float vRange;
uniform float uIconRadius;
uniform float uRangeRadius;
uniform float uPixelWidth;
out vec4 fragColor;

float disc(vec2 p, float radius) {
  float aa = max(fwidth(length(p)), 0.015);
  return 1.0 - smoothstep(radius - aa, radius + aa, length(p));
}

void main() {
  float distance = length(vOffset);
  vec3 color = vec3(0.76, 0.84, 0.40);
  float alpha = 0.0;
  if (vRange > 0.5) {
    float edge = 1.0 - smoothstep(uPixelWidth * 0.5, uPixelWidth * 1.5, abs(distance - uRangeRadius));
    alpha = max(edge * 0.65, (1.0 - smoothstep(uRangeRadius - uPixelWidth, uRangeRadius, distance)) * 0.07);
  }

  vec2 p = vOffset / uIconRadius;
  float backplate = disc(p, 0.96);
  if (backplate > 0.0) {
    color = mix(color, vec3(0.09, 0.12, 0.07), backplate);
    alpha = mix(alpha, 0.88, backplate);
    float glyph = 0.0;
    vec3 glyphColor;
    if (vKind < 0.5) {
      // Nectar: a small five-petal flower.
      for (int i = 0; i < 5; i++) {
        float angle = float(i) * 1.25663706;
        glyph = max(glyph, disc(p - vec2(cos(angle), sin(angle)) * 0.35, 0.28));
      }
      glyphColor = vec3(1.0, 0.77, 0.29);
      color = mix(color, glyphColor, glyph);
      color = mix(color, vec3(0.55, 0.30, 0.10), disc(p, 0.20));
    } else if (vKind < 1.5) {
      // Fruit: berries and a leaf, distinguishable without labels.
      glyph = max(disc(p - vec2(-0.24, 0.08), 0.32), disc(p - vec2(0.25, 0.16), 0.32));
      glyphColor = vec3(0.96, 0.34, 0.43);
      color = mix(color, glyphColor, glyph);
      color = mix(color, vec3(0.54, 0.78, 0.28), disc((p - vec2(0.15, -0.37)) * vec2(1.0, 1.8), 0.25));
    } else {
      // Decaying wood: a log with a visible light cut end.
      vec2 logP = vec2(p.x * 0.85 + p.y * 0.53, p.y * 0.85 - p.x * 0.53);
      glyph = 1.0 - smoothstep(0.28, 0.34, length(vec2(max(abs(logP.x) - 0.34, 0.0), logP.y)));
      glyphColor = vec3(0.67, 0.44, 0.25);
      color = mix(color, glyphColor, glyph);
      color = mix(color, vec3(0.93, 0.77, 0.46), disc((logP - vec2(0.34, 0.0)) * vec2(1.5, 1.0), 0.25));
    }
    float rim = max(0.0, disc(p, 0.96) - disc(p, 0.84));
    color = mix(color, vec3(0.80, 0.87, 0.56), rim * 0.70);
  }
  if (alpha < 0.001) discard;
  fragColor = vec4(color, alpha);
}
