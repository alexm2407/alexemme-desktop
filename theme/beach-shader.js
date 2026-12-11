// Derivato da Deskland Preview (GPL-3.0). Crediti e modifiche in NOTICE.txt.
'use strict';

const VS = `#version 300 es
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

// Keep the clock period in sync with the GLSL wave-layer hash below.
const waveCyclePeriod = 4096;
const FS = `#version 300 es
precision highp float;
uniform sampler2D uNoise, uFA, uFB;
uniform sampler2D uSandMaterial, uStoneMaterial;
uniform float uPhotoMaterials;
uniform vec2 uRes, uGrid;
uniform float uScale, uSeed, uStep, uMix, uTime, uWaveTravel, uRunup, uShallow, uShoal, uGrain, uWave, uSigma, uSpacing;
uniform float uShoalAlpha, uFoamAmount, uReflections, uSparkLayers;
uniform float uTsunamiProgress, uTsunamiIntensity;
uniform vec3 uWaterLight, uShallowsLight, uSandLight, uFoamLight, uDecorLight;
uniform vec3 uWaterShift, uSandShift;
uniform float uBrightness;
uniform float uKayN;
uniform vec4 uKay[4];          // x, y, 朝向, 划桨相位
uniform vec4 uKayOpacity;     // One alpha per vessel, for the hull, rider, paddle and shadow.
out vec4 o;

// Colori sRGB del prototipo GPL di Spiaggia, dai bassi fondali al mare aperto.
const vec3 SEA0 = vec3(0.74, 0.93, 0.87), SEA1 = vec3(0.47, 0.87, 0.84), SEA2 = vec3(0.17, 0.76, 0.81);
const vec3 SEA3 = vec3(0.03, 0.66, 0.79), SEA4 = vec3(0.00, 0.56, 0.73);
// Dalla sabbia chiara a quella bagnata, con la schiuma neutra.
const vec3 SAND0 = vec3(0.97, 0.93, 0.88), SAND1 = vec3(0.91, 0.85, 0.84), SAND2 = vec3(0.82, 0.76, 0.79), SAND3 = vec3(0.71, 0.67, 0.75);
const vec3 FOAM = vec3(0.98, 0.99, 0.98);
// 湿沙：被水泡过的沙子，比干沙深一点、偏黄（岸边那一圈都往这个颜色靠）
const vec3 WETSAND = vec3(0.93, 0.86, 0.72);

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
// 颗粒和反光点用的随机数（Dave Hoskins 的 hash12）：对整数格子坐标也足够"乱"，不会排成行列
float hash2(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float ss(float a, float b, float x) { float t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
vec4 N(vec2 p, float scale) { return texture(uNoise, p / scale + uSeed * 0.013); }
// By AlexEmme
// A sparse atlas along the signed shoreline. Darker stones disappear under deeper water.
vec3 coastalStones(vec3 surface, vec2 p, float depth) {
  float band = ss(-41.0, -22.0, depth) * (1.0 - ss(28.0, 62.0, depth));
  if (band < 0.002 || uPhotoMaterials < 0.5) return surface;
  const float size = 94.0;
  mat2 twist = mat2(0.94, 0.342, -0.342, 0.94);
  vec2 grid = twist * p / size;
  vec2 cell = floor(grid);
  vec2 key = cell + vec2(uSeed * 1.7, uSeed * 1.31);
  float pick = hash2(key + 9.1);
  if (pick > mix(0.32, 0.55, N(cell * size + 22.0, 220.0).a)) return surface;

  vec2 center = 0.5 + 0.19 * (vec2(hash2(key + 3.2), hash2(key + 8.6)) - 0.5);
  vec2 offset = (fract(grid) - center) * size;
  float radius = mix(10.0, 23.0, pow(hash2(key + 2.4), 1.4));
  if (dot(offset, offset) > (radius + 8.0) * (radius + 8.0)) return surface;
  vec2 axis = normalize(vec2((hash2(key + 13.2) - 0.5) * 0.7, 0.8));
  vec2 position = vec2(dot(offset, axis), dot(offset, vec2(-axis.y, axis.x))) / radius;
  float tileIndex = floor(hash2(key + 4.9) * 4.0);
  vec2 tile = vec2(mod(tileIndex, 2.0), floor(tileIndex / 2.0));
  vec2 insideTile = clamp(position * 0.46 + 0.5, 0.016, 0.984);
  vec4 stone = texture(uStoneMaterial, (tile + insideTile) * 0.5);
  float sinking = ss(2.0, 49.0, depth);
  float shadow = 1.0 - ss(0.66, 1.0, length(position - vec2(0.24, 0.29)));
  surface *= 1.0 - shadow * band * (1.0 - sinking * 0.8) * 0.24;
  vec3 lit = mix(stone.rgb * uSandLight, stone.rgb * vec3(0.61, 0.83, 0.78) * uShallowsLight, sinking);
  return mix(surface, lit, stone.a * band * (1.0 - 0.78 * sinking));
}
float photographicSand(vec2 p) {
  if (uPhotoMaterials < 0.5) return 1.0;
  vec3 photograph = texture(uSandMaterial, p / 193.0).rgb;
  float relief = dot(photograph, vec3(0.299, 0.587, 0.114)) - 0.70;
  return clamp(1.0 + relief * 0.48, 0.85, 1.12);
}
float fieldS(sampler2D t, vec2 p) { return texture(t, (p / uStep + 0.5) / uGrid).r; }

vec3 seaRamp(float v) {
  v = clamp(v, 0.0, 1.0) * 4.0;
  if (v < 1.0) return mix(SEA0, SEA1, v);
  if (v < 2.0) return mix(SEA1, SEA2, v - 1.0);
  if (v < 3.0) return mix(SEA2, SEA3, v - 2.0);
  return mix(SEA3, SEA4, v - 3.0);
}
vec3 sandRamp(float v) {
  v = clamp(v, 0.0, 1.0) * 3.0;
  if (v < 1.0) return mix(SAND0, SAND1, v);
  if (v < 2.0) return mix(SAND1, SAND2, v - 1.0);
  return mix(SAND2, SAND3, v - 2.0);
}
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
// Worley（细胞）噪声：x = F1，y = F2。F2 - F1 很小的地方是细胞边界 → 用来画光网、碎沫网
vec2 worley(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  float d1 = 8.0, d2 = 8.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(float(x), float(y)), c = i + g;
    vec2 r = g + vec2(hash(c + uSeed), hash(c + uSeed + 17.3)) * 0.8 + 0.1 - f;
    float d = dot(r, r);
    if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
  }
  return vec2(sqrt(d1), sqrt(d2));
}
// 皮划艇船身：两头尖的梭形，返回有符号距离（<0 在船内）
float hullSD(vec2 q) {
  float L = 22.0, Wd = 5.4;
  float t = clamp(q.x / L, -1.0, 1.0);
  float w = Wd * (1.0 - t * t);
  return max(abs(q.y) - w, abs(q.x) - L);
}
float segSD(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0); return length(pa - ba * h); }
// 桨：一根细杆 + 两头红色桨叶
vec2 paddleSD(vec2 q, float ph) {
  float a = 1.5708 + sin(ph) * 0.55;
  vec2 dir = vec2(cos(a), sin(a)) , c = vec2(0.5, 0.0);
  float shaft = segSD(q, c - dir * 13.0, c + dir * 13.0) - 0.7;
  vec2 b1 = q - (c + dir * 13.5), b2 = q - (c - dir * 13.5);
  mat2 r = rot(-a);
  vec2 l1 = r * b1, l2 = r * b2;
  float blade = min(length(l1 / vec2(3.6, 1.6)) - 1.0, length(l2 / vec2(3.6, 1.6)) - 1.0) * 1.6;
  return vec2(shaft, blade);
}
float stormDistance(vec2 p) { return mix(fieldS(uFA, p), fieldS(uFB, p), uMix); }

vec3 tsunamiColor(vec3 col, vec2 p, float s, float s0, vec2 nrm, float grain) {
  float progress = uTsunamiProgress;
  float power = uTsunamiIntensity;
  if (power < 0.001 || progress <= 0.0 || progress >= 1.0) return col;

  float inlandReach = clamp((48.0 + uSigma * 0.88) * mix(0.55, 1.15, power), 34.0, 152.0);
  float offshore = min(390.0, max(155.0, min(uRes.x, uRes.y) * 0.33) + 60.0 * power);
  offshore = min(offshore, uSigma * 3.4);
  float crest = mix(offshore, -inlandReach * 0.39, ss(0.03, 0.57, progress));
  float curl = ss(0.03, 0.27, progress) * (1.0 - ss(0.48, 0.65, progress));
  float body = mix(36.0, 105.0, power) * (0.33 + 0.67 * curl);
  if (s < -inlandReach - 24.0 || s > max(crest + body * 1.5 + 24.0, 59.0)) return col;

  // La sonda verso il mare esclude le pozze. La normale locale smussata rende continua la risalita.
  float openWater = 1.0;
  if (s < 112.0) {
    vec2 dx = vec2(9.0, 0.0), dy = vec2(0.0, 9.0);
    vec2 slope = vec2(stormDistance(p + dx) - stormDistance(p - dx),
                      stormDistance(p + dy) - stormDistance(p - dy));
    vec2 normal = length(slope) > 0.1 ? normalize(slope) : nrm;
    float depth = stormDistance(p + normal * max(0.0, 110.0 - s0));
    openWater = ss(38.0, 96.0, depth);
  }
  if (openWater < 0.005) return col;

  float visibility = power * openWater * ss(0.018, 0.16, progress) * (1.0 - ss(0.87, 1.0, progress));
  vec4 swell = N(p + vec2(uTime * 2.8, -uTime * 1.6), 1370.0);
  float localOffset = (swell.g - 0.5) * mix(8.0, 24.0, power);
  float distance = s + localOffset - crest;
  float approach = (1.0 - ss(0.49, 0.65, progress)) * visibility;
  float face = ss(-0.2 * body, -0.035 * body, distance)
    * (1.0 - ss(0.18 * body, 1.06 * body, distance));
  float trough = ss(0.05 * body, 0.32 * body, distance)
    * (1.0 - ss(0.69 * body, 1.30 * body, distance));
  vec3 deepWave = clamp(mix(SEA3, SEA4, 0.6) + uWaterShift, 0.0, 1.0) * uWaterLight;
  vec3 highWave = clamp(mix(SEA0, SEA2, 0.42) + uWaterShift, 0.0, 1.0) * uWaterLight;
  col = mix(col, deepWave * vec3(0.54, 0.67, 0.80), trough * approach * 0.64);
  vec3 curvedFace = mix(highWave * 0.82, deepWave * 0.59, ss(0.0, body * 0.48, distance));
  col = mix(col, curvedFace * (0.92 + 0.17 * swell.r), face * approach * 0.94);

  // Il bordo illuminato sporge dal dorso, poi si spezza in schiuma e lascia il velo sulla sabbia.
  float breaking = ss(0.31, 0.51, progress);
  float lipWidth = mix(4.5, 14.0, power * (0.48 + 0.52 * curl));
  float lip = 1.0 - ss(lipWidth * 0.26, lipWidth, abs(distance + curl * body * 0.11));
  vec3 lipTint = mix(highWave, FOAM * uFoamLight, 0.35 + 0.61 * uFoamAmount);
  col = mix(col, lipTint, lip * approach * 0.96);
  float spray = (1.0 - ss(2.0, lipWidth * 2.9, abs(distance + curl * body * 0.17)))
    * ss(0.38, 0.72, swell.b) * (0.19 + breaking * 0.54);
  col = mix(col, FOAM * uFoamLight, step(grain, spray) * approach * uFoamAmount * 0.83);

  float rush = ss(0.40, 0.69, progress);
  float returnFlow = ss(0.69, 0.94, progress);
  float furthest = mix(8.0, -inlandReach, rush);
  float front = mix(furthest, 13.0, returnFlow);
  float bed = s + localOffset * 0.62;
  float nearBeach = 1.0 - ss(12.0, 59.0, s);
  float wet = ss(furthest - 12.0, furthest + 16.0, bed) * nearBeach;
  float film = ss(front - 1.6, front + 10.0 + 13.0 * returnFlow, bed) * nearBeach;
  float surged = visibility * ss(0.37, 0.57, progress);
  vec3 dampSand = clamp(WETSAND * vec3(0.76, 0.80, 0.86) + uSandShift, 0.0, 1.0) * uSandLight;
  vec3 waterFilm = clamp(mix(WETSAND, SEA1, 0.45) + uSandShift * 0.5 + uWaterShift * 0.38, 0.0, 1.0)
    * uShallowsLight;
  col = mix(col, dampSand, wet * surged * (0.30 + 0.19 * returnFlow));
  col = mix(col, waterFilm, film * surged * (0.57 - 0.31 * returnFlow));

  float rimDistance = abs(bed - front - 2.0);
  float foamEdge = (1.0 - ss(1.0, 6.4, rimDistance)) * (0.29 + 0.67 * swell.a);
  float bubbles = film * (1.0 - ss(7.0, 39.0, abs(bed - front))) * ss(0.41, 0.70, swell.r) * 0.37;
  float inlandRim = mix(1.0, 0.73, ss(-uSigma * 0.48, -uSigma * 0.93, s));
  float broken = max(foamEdge, step(grain, bubbles) * 0.56) * (1.0 - returnFlow * 0.89) * inlandRim;
  return mix(col, FOAM * uFoamLight, broken * surged * uFoamAmount);
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, uRes.y * uScale - gl_FragCoord.y) / uScale;
  float t = uTime;
  // 喷绘颗粒：约 1.3px 的随机点（静止，像印刷纸面上的颗粒）
  vec2 gp = floor(p * (0.78 * max(uScale, 1.0)));   // 按屏幕的实际像素取颗粒（高分屏上不会变成一块块的小方块）
  // 用 hash2：旧 hash 对整数坐标每几十像素循环一次，最亮的颗粒会排成一格格的点阵
  float g1 = hash2(gp + 0.5), g2 = hash2(gp + 7.3);
  float gAmt = uGrain;

  float s0 = mix(fieldS(uFA, p), fieldS(uFB, p), uMix);
  float s = s0 + (N(p, 700.0).r - 0.5) * 10.0;

  // 浪的时钟：沿岸只有大尺度的先后差异，一长段海岸整齐地涌上来
  float wv = uWave;                                // 浪的大小：放大线宽、水雾
  float lam = uSpacing;                            // 浪的间距（px）
  // 沿岸的先后差异要很平缓：用最粗的一层噪声、放大尺度。原来 r 通道带 37px 的细节，
  // 沿岸走一百来像素浪的节奏就差四分之一拍，新浪的侧边从岸线陡直地立起来，两拍交界处白边戛然而止（像个缺口）
  float along = N(p, 4200.0).b * 1.2;
  float u = uWaveTravel / lam + along;             // 每 1.0 = 一道浪
  float fu = fract(u), cyc = floor(u);

  // 浪的能量：只有开阔海面才起浪。往陆地、往海各探一段：
  // 陆地太窄（探到对面的水）或水域太小（探不到深水）→ 浪减弱到平静
  vec2 gr = vec2(dFdx(s0), -dFdy(s0));
  vec2 nrm = length(gr) > 1e-4 ? normalize(gr) : vec2(0.0, 1.0);
  float energy = 1.0;
  if (s > -20.0 && s < max(105.0, lam * 1.35)) {
    float sIn = mix(fieldS(uFA, p - nrm * 45.0), fieldS(uFB, p - nrm * 45.0), uMix);
    float sOut = mix(fieldS(uFA, p + nrm * 70.0), fieldS(uFB, p + nrm * 70.0), uMix);
    energy = mix(ss(2.0, -18.0, sIn), 1.0, ss(15.0, 40.0, s)) * ss(25.0, 70.0, sOut);
  }
  // 沙滩上（冲上来的薄水、湿沙带）用"岸线处"的能量：沿法线回到岸线上再往两边探。
  // 不能按像素自己的位置探——越往岸上离开阔水面越远、能量越小，薄水冲多远就取决于像素自己在哪，
  // 岸线一拐弯探的方向变得快，前沿就出现台阶和缺口
  // sW：薄水层用的"离岸距离"。往岸上走，岸线急拐弯处的等距线会收成尖角（湿痕、水膜前沿出现楔形），
  // 所以用周围 10px 的平均值把尖角磨圆；贴着水边时仍用原值，水膜和岸线对得上
  float shoreE = 0.0, sW = s;
  if (s < 4.0 && s > -uSigma * 0.78 - 12.0) {         // 只有薄水冲得到的那一条沙滩需要（再往里的干沙不用算）
    // 法线也用前后左右的差来算：dFdx 在场纹理每个 5px 格子边上会跳，拐角处探的位置跟着跳
    #define SF(q) mix(fieldS(uFA, q), fieldS(uFB, q), uMix)
    float fR = SF(p + vec2(10.0, 0.0)), fL = SF(p - vec2(10.0, 0.0)), fD = SF(p + vec2(0.0, 10.0)), fU = SF(p - vec2(0.0, 10.0));
    vec2 g10 = vec2(fR - fL, fD - fU);
    vec2 n10 = length(g10) > 1e-3 ? normalize(g10) : nrm;
    vec2 sp = p - n10 * s0;
    float eIn = SF(sp - n10 * 45.0), eOut = SF(sp + n10 * 70.0);
    shoreE = ss(2.0, -18.0, eIn) * ss(25.0, 70.0, eOut);
    sW = mix(s, (fR + fL + fD + fU) * 0.25 + (s - s0), ss(-2.0, -16.0, s));
  }

  vec3 col;
  if (s > 2.0) {
    // ---------- 海 ----------
    float depth = pow(clamp(max(s - uShoal * 0.45, 0.0) / (uShallow * 1.3), 0.0, 1.0), 0.62);
    col = clamp(seaRamp(depth + (g1 - 0.5) * 0.09 * gAmt) + uWaterShift, 0.0, 1.0) * uWaterLight;                               // 颗粒渐变

    // 斑驳光斑：扭曲后的噪声取阈值，边缘用颗粒打散；越近岸越密；缓慢流动
    vec2 drift = vec2(t * 2.2, t * 0.9);
    // 海面不画纹理：只有极淡、缓慢流动的大块明暗；深海零星闪烁的阳光反光点
    float deepK = ss(uShallow * 0.35, uShallow * 1.1, s);
    col *= 1.0 + (N(p + drift * 4.0, 1600.0).r - 0.5) * (0.03 + 0.04 * uReflections) * ss(0.0, uShoal + 40.0, s);
    // 阳光反光点：两层大小不同、互相旋转错开的格子，每格随机放一个点（位置、大小、闪烁节奏都随机），
    // 再按大尺度噪声成片聚集 → 看不出格子
    float glitter = ss(0.32, 0.72, N(p + drift * 3.0, 520.0).g) * deepK;
    float spark = 0.0;
    for (int L = 0; L < 2; L++) {
      if (float(L) >= uSparkLayers || uReflections < 0.001) break;
      float fl = float(L), cs = L == 0 ? 23.0 : 37.0;
      mat2 R = rot(L == 0 ? 0.62 : -1.13);
      vec2 q = R * p / cs + fl * 17.3;
      vec2 cell = floor(q), f = fract(q);
      vec2 seedc = cell + fl * 51.7 + uSeed * 0.1;
      if (hash2(seedc) > (L == 0 ? 0.11 : 0.16) * glitter) continue;
      vec2 c = 0.15 + 0.7 * vec2(hash2(seedc + 1.3), hash2(seedc + 2.9));
      float life = fract(t * (0.3 + 0.35 * hash2(seedc + 8.1)) + hash2(seedc + 5.7));
      float tw = ss(0.0, 0.1, life) * (1.0 - ss(0.2, 0.45, life));
      float r = 0.7 + 0.9 * hash2(seedc + 3.3);
      spark = max(spark, (1.0 - ss(r * 0.5, r * 1.5, length((f - c) * cs))) * tw);
    }
    col = mix(col, vec3(0.95, 1.0, 1.0) * uFoamLight, spark * 0.85 * uReflections);

    // 透明浅滩：水浅到能看见沙底，越往外越被青绿色盖住（过渡同样用颗粒喷出来）
    float shoal = uShoal;
    if (shoal > 0.5 && uShoalAlpha > 0.001) {
      float k = clamp(ss(shoal * 0.15, shoal * 1.25, s) + (g2 - 0.5) * 0.16 * gAmt, 0.0, 1.0);
      if (k < 1.0) {
        vec3 bed = mix(vec3(0.97, 0.91, 0.79), vec3(0.88, 0.90, 0.77), ss(0.0, shoal, s));
        vec3 tint = mix(vec3(0.93, 0.99, 0.96), vec3(0.62, 0.92, 0.88), ss(0.0, shoal * 0.9, s));
        vec3 floorColor = clamp(bed * tint + uSandShift * 0.55 + uWaterShift * 0.32, 0.0, 1.0);
        col = mix(floorColor * uShallowsLight, col, mix(1.0, k, uShoalAlpha));
      }
    }
    // La sabbia mantiene la stessa luce sopra e sotto il pelo dell'acqua.
    float shoreline = ss(2.0, 38.0, s);
    vec3 wetBed = clamp(mix(sandRamp((g1 - 0.5) * 0.1 * gAmt), WETSAND, 0.6) + uSandShift, 0.0, 1.0);
    col = mix(col, wetBed * mix(uSandLight, uShallowsLight, shoreline) * photographicSand(p), 1.0 - shoreline);

    // 皮划艇的影子（清澈的水，影子落在海底）
    float shadow = 0.0;
    for (int i = 0; i < 4; i++) {
      if (float(i) >= uKayN) break;
      vec4 k = uKay[i];
      vec2 shadowOffset = p - k.xy - vec2(8.0, 13.0);
      if (uKayOpacity[i] <= 0.0 || dot(shadowOffset, shadowOffset) > 900.0) continue;
      vec2 q2 = rot(-k.z) * shadowOffset / 0.87;
      float sd = hullSD(q2);
      vec2 pd = paddleSD(q2, k.w);
      shadow = max(shadow, uKayOpacity[i] * ss(1.6, -1.6, min(sd, min(pd.x, pd.y))));
    }
    col = mix(col, col * vec3(0.62, 0.78, 0.84), shadow * 0.7);

    // ---------- 海里的浪 ----------
    float dd = s - 2.0;
    // 远一点的浪线：向岸推进，到岸的那一刻正好推出一层薄水
    float ph = (s + uWaveTravel) / lam + along;
    float fr = fract(ph);
    float dpx = min(fr, 1.0 - fr) * lam;
    // 浪从远处推进到岸边：离岸约 1.35 个浪距处淡淡出现，越近越实（海里平时只有一道浪线）；一直推到水边才消失（不提前淡出，
    // 否则浪线没到岸就没了，到岸那一下的水雾像是凭空冒出来的）
    float vis = (1.0 - ss(lam * 0.45, lam * 1.35, s)) * ss(0.0, 4.0, dd) * energy;
    // 靠近岸开始破碎：浪线变粗、更白，身后的颗粒水雾更多
    float brk = 1.0 - ss(8.0, 55.0, s);
    float cw = wv * (1.0 + 0.8 * brk);
    float crest = (1.0 - ss(0.7 * cw, 1.9 * cw, dpx)) * vis * (0.55 + 0.4 * brk);
    float crestSpray = exp(-fr * lam / (7.0 * cw)) * vis * (0.25 + 0.4 * brk);        // 浪线后方的颗粒水雾
    // 浪到岸的那一刻再轻轻迸一下水雾（只是推上来的浪的延续，不是主角）
    float burst = exp(-fu * 4.5) * ss(0.0, 0.04, fu);
    float spray = exp(-dd / (6.0 * wv)) * burst * energy * 0.45;
    float foam = max(crest, step(g2, max(spray, crestSpray)));
    col = mix(col, FOAM * uFoamLight, foam * uFoamAmount);
  } else {
    // ---------- 沙滩（干沙 + 靠水的一窄条常湿带）----------
    float relief = N(p, 74.0).r - 0.5;
    float contour = (N(p, 260.0).g - 0.5) * 7.0;
    float wet = ss(-17.5 - 8.0 * shoreE, 1.5, s + contour);
    float damp = ss(-42.0, -3.0, s + contour) * (1.0 - wet);
    vec3 ivory = sandRamp(max(0.0, (g1 - 0.50) * 0.11 * gAmt));
    vec3 dry = mix(ivory, vec3(0.96, 0.85, 0.67), 0.27 + relief * 0.22);
    vec3 moist = mix(vec3(0.88, 0.78, 0.61), WETSAND * vec3(0.94, 0.91, 0.87), wet);
    vec3 sand = mix(dry, moist, wet * 0.76 + damp * 0.29);
    float stipple = (g2 - 0.5) * (0.08 + 0.025 * wet) + relief * 0.077;
    col = clamp(sand * (1.0 + stipple) * photographicSand(p) + uSandShift, 0.0, 1.0) * uSandLight;
  }

  col = coastalStones(col, p, s);

  // ---------- 一层层冲上沙滩的薄水 ----------
  // 同时有 3 层：各自推进 → 停住 → 回落，最高点各不相同；前沿一道颗粒白边，退去后留下慢慢消失的湿痕
  // 冲得再高也不淹到图标：图标边缘大约在 s ≈ -离岸距离 处，留出余量
  // ×0.25：开阔岸边冲浪幅度 120 时约冲上 30px，和原来（按像素位置探能量时实际达到的）一样
  float reachBase = min(uRunup * 0.25 * shoreE * (0.85 + 0.3 * N(p, 900.0).g), uSigma * 0.78);
  // 薄水、湿痕不在岸线处一刀切：往海里再延伸一段、慢慢淡出（开阔岸边才有，小水塘里没有浪）
  float wk = (1.0 - ss(2.0, 38.0, s)) * mix(1.0, energy, ss(2.0, 10.0, s));
  if ((s < 4.0 && reachBase > 0.5) || (s >= 4.0 && wk > 0.01)) {
    vec3 FILM = clamp(WETSAND + uSandShift, 0.0, 1.0) * mix(uSandLight, uShallowsLight, ss(2.0, 38.0, s));
    vec3 MARK = FILM * 0.97;
    float onSand = step(s, 4.0);                                                  // 前沿白边只画在沙滩上
    // 薄水退去时留下的网状碎沫（跟着回流的水往海里漂）
    vec2 wl = worley((p - nrm * fu * 8.0) / 7.0);
    float laceNet = (1.0 - ss(0.03, 0.1, wl.y - wl.x)) * ss(0.4, 0.62, N(p + vec2(t * 2.0, 0.0), 120.0).g);
    float wetMem = 0.0, filmA = 0.0;
    vec4 layers[3];
    for (int j = 0; j < 3; j++) {
      float a = fu + float(j);                                                    // 这一层的"年龄"（单位：一道浪的周期）
      // The travel input wraps at whole cycles. Keep the advancing and older wave layers continuous.
      float cycle = mod(cyc - float(j) + 2048.0, 4096.0) - 2048.0;
      float amp = reachBase * (0.5 + 0.5 * hash(vec2(cycle, 3.7)));
      float front = a < 0.45 ? mix(3.0, -amp, 1.0 - pow(1.0 - a / 0.45, 2.2))    // 推进：先快后慢
                             : mix(-amp, 3.0, ss(0.45, 1.4, a));                  // 回落
      float reached = ss(-amp - 4.0, -amp + 12.0, sW);                         // 边缘很软：不留一道线
      wetMem = max(wetMem, reached * (1.0 - ss(0.45, 2.8, a)) * ss(0.2, 0.45, a));
      float alpha = a < 0.45 ? 0.42 : 0.42 * (1.0 - ss(0.45, 1.4, a));
      // 回落的水边会越退越薄、没有清楚的边：上沿逐渐羽化，和后面冲上来的浪交叉时不会出现一个硬角（缺口）
      float feather = 1.0 + 16.0 * ss(0.45, 1.1, a);
      filmA = max(filmA, ss(front - 1.0, front + feather, sW) * alpha * 1.6);
      layers[j].w = feather;
      layers[j].xyz = vec3(front, a, amp);
    }
    // 湿痕：水到过的地方沙子更深一点（偏黄的湿沙色），只是淡淡一层
    col = mix(col, MARK, wetMem * 0.18 * wk);
    // 冲上来的薄水：几层重叠的地方只算最厚的那层（一层层相乘会越叠越暗）。
    // 被水盖住的沙子变成偏黄的湿沙色（一部分相乘、保留下面沙子的颗粒；一部分直接往湿沙色靠）。
    // 不能乘青绿：偏粉的沙子乘上青绿会互相抵消成灰色，岸边一圈发暗
    col = mix(col, mix(col * vec3(0.98, 0.96, 0.90), FILM, 0.6), filmA * wk);
    // 由老到新画薄水层的碎沫和白边
    for (int j = 2; j >= 0; j--) {
      float front = layers[j].x, a = layers[j].y, amp = layers[j].z;
      float cov = ss(front - 1.0, front + layers[j].w, sW);
      float lace = laceNet * cov * ss(0.4, 0.6, a) * (1.0 - ss(0.7, 1.4, a)) * wk;
      col = mix(col, FOAM * uFoamLight, lace * 0.75 * uFoamAmount);
      float edgeK = a < 0.45 ? 1.0 : 1.0 - ss(0.45, 1.05, a);
      float d = sW - front;
      float lineE = (1.0 - ss(0.8 * wv, 1.9 * wv, abs(d - 0.9 * wv))) * edgeK * onSand;    // 前沿白边
      float sprayE = exp(-max(d, 0.0) / (5.0 * wv)) * cov * edgeK * 0.5 * onSand;         // 白边身后的颗粒水雾
      col = mix(col, FOAM * uFoamLight, max(lineE * 0.95, step(g1, sprayE)) * uFoamAmount);
    }
  }

  col = tsunamiColor(col, p, s, s0, nrm, g1);

  // ---------- 皮划艇 ----------
  for (int i = 0; i < 4; i++) {
    if (float(i) >= uKayN) break;
    vec4 k = uKay[i];
    vec2 q = rot(-k.z) * (p - k.xy);
    if (uKayOpacity[i] <= 0.0 || dot(q, q) > 900.0) continue;
    q /= 0.87;
    float sd = hullSD(q);
    vec2 pd = paddleSD(q, k.w);
    // 桨在船下面的部分先画
    vec3 kc = col;
    float mh = ss(0.7, -0.7, sd);
    if (mh > 0.0) {
      float tt = clamp(q.x / 22.0, -1.0, 1.0);
      float wd = 5.4 * (1.0 - tt * tt);
      vec3 hull = mix(vec3(0.99, 0.84, 0.16), vec3(1.0, 0.93, 0.45), 1.0 - ss(0.2, 0.7, abs(q.y) / max(wd, 0.5)));
      hull = mix(hull, vec3(0.90, 0.64, 0.10), ss(0.78, 1.0, abs(q.y) / max(wd, 0.5)));
      // 甲板上的白色小圆点（舱口盖）
      hull = mix(hull, vec3(0.97, 0.96, 0.9), 1.0 - ss(1.0, 1.6, length(q - vec2(13.0, 0.0))));
      hull = mix(hull, vec3(0.97, 0.96, 0.9), 1.0 - ss(1.0, 1.6, length(q - vec2(-12.0, 0.0))));
      // 座舱
      hull = mix(hull, vec3(0.30, 0.24, 0.20), 1.0 - ss(0.0, 0.6, length((q - vec2(-1.0, 0.0)) / vec2(6.0, 2.8)) - 1.0));
      kc = mix(kc, hull * uDecorLight, mh);
    }
    // 人：橙色救生衣 + 深色头
    float body = ss(0.5, -0.5, length(q - vec2(-1.5, 0.0)) - 3.3);
    kc = mix(kc, vec3(0.96, 0.55, 0.18) * uDecorLight, body);
    float head = ss(0.5, -0.5, length(q - vec2(0.2, 0.0)) - 2.0);
    kc = mix(kc, vec3(0.22, 0.17, 0.16) * uDecorLight, head);
    // 桨
    float sh = ss(0.5, -0.5, pd.x), bl = ss(0.5, -0.5, pd.y);
    kc = mix(kc, vec3(0.28, 0.24, 0.26) * uDecorLight, sh);
    kc = mix(kc, vec3(0.90, 0.28, 0.22) * uDecorLight, bl);
    col = mix(col, kc, uKayOpacity[i]);
  }

  // 印刷感：整体再叠一层极轻的颗粒
  col *= 1.0 + (g2 - 0.5) * 0.035 * gAmt;
  o = vec4(col * uBrightness, 1.0);
}`;
