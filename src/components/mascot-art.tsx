import type { ReactNode } from 'react';
import { Circle, Ellipse, G, Path, Rect } from 'react-native-svg';
import type { Mascot, MascotPalette } from '@/lib/theme';

/**
 * The two mascots' drawings (owner, 2026-12-18), in a 200 × 240 box, split into the parts that move: legs,
 * torso, each arm's upper half (turns at the shoulder) and forearm (turns at the elbow), and the helmet (tilts
 * at the neck). The left arm (the figure's right) is drawn once and mirrored for the other side. This is
 * placeholder art until the Azi Checklist's mascot is designed: swap the paths, keep the parts and pivots.
 */

export const ART_W = 200;
export const ART_H = 240;

export type Pivot = { x: number; y: number };

export type MascotArt = {
  /** Where each part turns, in art units; the other arm's pivots are mirrored from these. */
  pivots: { neck: Pivot; shoulder: Pivot; elbow: Pivot; hair: Pivot };
  floor: (c: MascotPalette) => ReactNode;
  hairBack?: (c: MascotPalette) => ReactNode;
  legs: (c: MascotPalette) => ReactNode;
  torso: (c: MascotPalette) => ReactNode;
  /** The figure's right arm (on the viewer's left), hanging down. */
  upperArm: (c: MascotPalette) => ReactNode;
  foreArm: (c: MascotPalette) => ReactNode;
  /** Hair that shows below the helmet over the shoulders; turns with the head, under the helmet. */
  hairFront?: (c: MascotPalette) => ReactNode;
  /** The helmet, without the visor glint (the component draws and animates that). */
  helmet: (c: MascotPalette) => ReactNode;
};

/** The visor: wide, rising over the nose like a sport helmet's. The glint is clipped to it. */
export const VISOR =
  'M51 59 C53 48 62 43 74 43 H126 C138 43 147 48 149 59 L150 75 C150 89 142 97 130 98 C119 99 110 93 100 93 C90 93 81 99 70 98 C58 97 50 89 50 75 Z';

const LINE = 2.6;

/** The full-face helmet both mascots wear: shell, chin bar, vents and the visor's side pivots. */
function helmet(c: MascotPalette) {
  return (
    <G strokeLinejoin="round">
      <Path
        d="M43 76 C43 37 69 11 100 11 C131 11 157 37 157 76 C157 99 151 115 139 125 C128 133 114 136 100 136 C86 136 72 133 61 125 C49 115 43 99 43 76 Z"
        fill={c.helmet}
        stroke={c.line}
        strokeWidth={LINE}
      />
      {/* Chin bar shade, its V vent and slots, the brow vent on top. */}
      <Path d="M49 101 C54 117 70 129 100 130 C130 129 146 117 151 101 C136 110 118 113 100 113 C82 113 64 110 49 101 Z" fill={c.helmetShade} />
      <Path d="M84 110 L100 119 L116 110" stroke={c.line} strokeWidth={2.6} strokeLinecap="round" fill="none" />
      <Path d="M92 124.5 H108" stroke={c.line} strokeWidth={2.4} strokeLinecap="round" />
      <Rect x={90} y={17} width={20} height={7} rx={3.5} fill={c.helmetShade} stroke={c.line} strokeWidth={1.8} />
      <Path d={VISOR} fill={c.visor} stroke={c.visorEdge} strokeWidth={2.2} />
      <Circle cx={48.5} cy={69} r={6.5} fill={c.helmetShade} stroke={c.line} strokeWidth={2} />
      <Circle cx={151.5} cy={69} r={6.5} fill={c.helmetShade} stroke={c.line} strokeWidth={2} />
      {/* Fixed reflections: the shell's gloss and a line along the visor's top. */}
      <Path d="M57 41 C65 27 81 18 98 17" stroke={c.shine} strokeOpacity={0.32} strokeWidth={5} strokeLinecap="round" fill="none" />
      <Circle cx={133} cy={27} r={2.6} fill={c.shine} fillOpacity={0.28} />
      <Path d="M64 51 C80 47.5 120 47.5 136 51" stroke={c.shine} strokeOpacity={0.2} strokeWidth={2.4} strokeLinecap="round" fill="none" />
    </G>
  );
}

function floorGlow(c: MascotPalette) {
  return <Ellipse cx={100} cy={235} rx={60} ry={5.5} fill={c.floor} />;
}

/** The biker: buffed (V-shaped, big shoulders and arms), all black: leather jacket, belt, heavy boots. */
const biker: MascotArt = {
  pivots: { neck: { x: 100, y: 130 }, shoulder: { x: 47, y: 136 }, elbow: { x: 37, y: 177 }, hair: { x: 100, y: 110 } },
  floor: floorGlow,
  legs: (c) => (
    <G stroke={c.line} strokeWidth={LINE} strokeLinejoin="round">
      <Path d="M66 184 H98 L96 216 H68 Z" fill={c.suit} />
      <Path d="M102 184 H134 L132 216 H104 Z" fill={c.suit} />
      <Path d="M62 208 H98 V228 C98 234 95 237 90 237 H58 C53 237 52 233 54 229 C56 220 59 213 62 208 Z" fill={c.boot} />
      <Path d="M138 208 H102 V228 C102 234 105 237 110 237 H142 C147 237 148 233 146 229 C144 220 141 213 138 208 Z" fill={c.boot} />
      <Path d="M55 233.5 H97 M145 233.5 H103" stroke={c.sole} strokeWidth={3.4} />
      <Path d="M64 216 H97 M136 216 H103" stroke={c.seam} strokeWidth={2} />
      <Rect x={74} y={212.5} width={8} height={7} rx={1.5} fill="none" stroke={c.zip} strokeWidth={1.6} />
      <Rect x={118} y={212.5} width={8} height={7} rx={1.5} fill="none" stroke={c.zip} strokeWidth={1.6} />
    </G>
  ),
  torso: (c) => (
    <G strokeLinejoin="round">
      <Path
        d="M55 125 C71 115 129 115 145 125 C158 132 162 146 157 159 C152 172 142 182 135 191 H65 C58 182 48 172 43 159 C38 146 42 132 55 125 Z"
        fill={c.suit}
        stroke={c.line}
        strokeWidth={LINE}
      />
      {/* Tee at the neck, wide notched lapels, the off-center zip of a biker jacket, pecs under the leather. */}
      <Path d="M85 120 L100 141 L115 120 Z" fill={c.suitShade} />
      <Path d="M86 120 L66 131 L77 155 L95 147 Z" fill={c.suitShade} stroke={c.seam} strokeWidth={2} />
      <Path d="M114 120 L134 131 L123 155 L105 147 Z" fill={c.suitShade} stroke={c.seam} strokeWidth={2} />
      <Path d="M107 147 L95 163 V184" stroke={c.zip} strokeWidth={2} fill="none" strokeLinecap="round" />
      <Rect x={92} y={163} width={6} height={4.5} rx={1} fill={c.zip} />
      <Path d="M56 156 C70 166 86 164 93 157 M107 157 C114 164 130 166 144 156" stroke={c.seam} strokeWidth={2} fill="none" strokeLinecap="round" />
      <Path d="M60 132 C66 127 74 124 80 123" stroke={c.shine} strokeOpacity={0.14} strokeWidth={3} strokeLinecap="round" fill="none" />
      <Path d="M63 181 H137 V190.5 H63 Z" fill={c.suitShade} stroke={c.line} strokeWidth={2} />
      <Rect x={91} y={179} width={18} height={13} rx={2} fill="none" stroke={c.zip} strokeWidth={2.2} />
    </G>
  ),
  upperArm: (c) => (
    <G strokeLinejoin="round">
      <Path
        d="M45 114 C28 114 17 127 18 144 C19 157 22 168 26 178 C30 187 47 187 50 178 C53 167 62 152 64 139 C66 124 58 114 45 114 Z"
        fill={c.suit}
        stroke={c.line}
        strokeWidth={LINE}
      />
      <Path d="M21 143 C32 151 50 151 62 140" stroke={c.seam} strokeWidth={2} fill="none" strokeLinecap="round" />
      <Path d="M29 123 C34 118 41 116 48 117" stroke={c.shine} strokeOpacity={0.16} strokeWidth={3} strokeLinecap="round" fill="none" />
      <Path d="M22 160 C24 167 26 172 28 176" stroke={c.shine} strokeOpacity={0.1} strokeWidth={2.5} strokeLinecap="round" fill="none" />
    </G>
  ),
  foreArm: (c) => (
    <G strokeLinejoin="round">
      <Path d="M25 172 C21 184 22 196 26 204 H50 C54 194 54 183 50 172 Z" fill={c.suit} stroke={c.line} strokeWidth={LINE} />
      <Rect x={24} y={200} width={28} height={9} rx={3.5} fill={c.suitShade} stroke={c.line} strokeWidth={2} />
      <Path d="M22 208 C19 218 26 228 38 228 C50 228 57 218 54 208 Z" fill={c.glove} stroke={c.line} strokeWidth={LINE} />
      <Path d="M27 214.5 H50" stroke={c.seam} strokeWidth={2} strokeLinecap="round" />
      <Path d="M44 221 C47 220 50 218 51 215" stroke={c.seam} strokeWidth={1.6} strokeLinecap="round" fill="none" />
    </G>
  ),
  helmet,
};

/** The bikeress: slim and fitted, all white: belted racing jacket, slim trousers, boots; blonde hair. */
const bikeress: MascotArt = {
  pivots: { neck: { x: 100, y: 130 }, shoulder: { x: 68, y: 136 }, elbow: { x: 61, y: 172 }, hair: { x: 100, y: 112 } },
  floor: floorGlow,
  hairBack: (c) => (
    <G strokeLinejoin="round">
      <Path
        d="M48 96 C42 126 34 158 37 186 C38 200 49 204 55 196 C59 206 72 206 75 196 H125 C128 206 141 206 145 196 C151 204 162 200 163 186 C166 158 158 126 152 96 Z"
        fill={c.hair}
        stroke={c.hairShade}
        strokeWidth={2.2}
      />
      <Path d="M44 128 C39 150 40 172 45 188 M156 128 C161 150 160 172 155 188" stroke={c.hairShade} strokeWidth={1.8} fill="none" strokeLinecap="round" />
      <Path d="M51 116 C47 134 46 152 49 168 M149 116 C153 134 154 152 151 168" stroke={c.hairShine} strokeWidth={2.6} fill="none" strokeLinecap="round" />
    </G>
  ),
  legs: (c) => (
    <G stroke={c.line} strokeWidth={LINE} strokeLinejoin="round">
      <Path d="M77 188 H98 L96.5 214 H79 Z" fill={c.suit} />
      <Path d="M102 188 H123 L121 214 H103.5 Z" fill={c.suit} />
      <Path d="M77 203 H97 V229 C97 234 94 237 89 237 H71 C66 237 65 233 67 230 C70 226 74 222 77 218 Z" fill={c.boot} />
      <Path d="M123 203 H103 V229 C103 234 106 237 111 237 H129 C134 237 135 233 133 230 C130 226 126 222 123 218 Z" fill={c.boot} />
      <Path d="M68 233.5 H96 M132 233.5 H104" stroke={c.sole} strokeWidth={3} />
      <Path d="M78 207 H96 M122 207 H104" stroke={c.seam} strokeWidth={1.6} />
    </G>
  ),
  torso: (c) => (
    <G strokeLinejoin="round">
      <Path
        d="M71 125 C81 118 119 118 129 125 C138 131 140 143 137 154 C135 162 130 167 127 171 C132 177 137 186 137 193 H63 C63 186 68 177 73 171 C70 167 65 162 63 154 C60 143 62 131 71 125 Z"
        fill={c.suit}
        stroke={c.line}
        strokeWidth={LINE}
      />
      {/* Racing collar, center zip, the fitted panels' seams, a slim belt at the waist. */}
      <Path d="M86 121 C92 127 108 127 114 121" stroke={c.seam} strokeWidth={2} fill="none" strokeLinecap="round" />
      <Path d="M100 127 V191" stroke={c.zip} strokeWidth={1.8} strokeLinecap="round" />
      <Rect x={97.5} y={134} width={5} height={7} rx={1.5} fill={c.zip} />
      <Path d="M79 131 C87 145 87 158 83 168 M121 131 C113 145 113 158 117 168" stroke={c.seam} strokeWidth={1.7} fill="none" strokeLinecap="round" />
      <Path d="M73 168 C88 172 112 172 127 168 L127.5 175 C112 179 88 179 72.5 175 Z" fill={c.suitShade} stroke={c.line} strokeWidth={1.8} />
      <Rect x={95} y={168.5} width={10} height={9} rx={2} fill={c.suit} stroke={c.zip} strokeWidth={1.8} />
      <Path d="M76 181 C74 185 72 189 71 192 M124 181 C126 185 128 189 129 192" stroke={c.seam} strokeWidth={1.6} fill="none" strokeLinecap="round" />
      <Path d="M66 141 C65 133 69 128 74 126" stroke={c.suitShade} strokeWidth={4} fill="none" strokeLinecap="round" />
    </G>
  ),
  upperArm: (c) => (
    <G strokeLinejoin="round">
      <Path
        d="M67 122 C58 122 53 131 53 143 C53 155 55 164 57 171 C59 178 68 178 70 171 C72 161 77 149 77 137 C77 128 73 122 67 122 Z"
        fill={c.suit}
        stroke={c.line}
        strokeWidth={LINE}
      />
      <Path d="M55 145 C62 149 70 148 76 142" stroke={c.seam} strokeWidth={1.6} fill="none" strokeLinecap="round" />
    </G>
  ),
  foreArm: (c) => (
    <G strokeLinejoin="round">
      <Path d="M55 168 C53 179 53 189 55 197 H69 C71 188 71 178 69 168 Z" fill={c.suit} stroke={c.line} strokeWidth={LINE} />
      <Rect x={53.5} y={194} width={17} height={6} rx={2.5} fill={c.suitShade} stroke={c.line} strokeWidth={1.8} />
      <Path d="M53 199 C51 207 55 214 62 214 C69 214 73 207 71 199 Z" fill={c.glove} stroke={c.line} strokeWidth={LINE} />
    </G>
  ),
  hairFront: (c) => (
    <G strokeLinejoin="round">
      <Path d="M51 106 C46 120 45 136 50 148 C53 155 61 153 60 146 C57 134 58 121 62 112 Z" fill={c.hair} stroke={c.hairShade} strokeWidth={2} />
      <Path d="M149 106 C154 120 155 136 150 148 C147 155 139 153 140 146 C143 134 142 121 138 112 Z" fill={c.hair} stroke={c.hairShade} strokeWidth={2} />
      <Path d="M52 128 C52 136 53 142 55 146 M148 128 C148 136 147 142 145 146" stroke={c.hairShine} strokeWidth={2} fill="none" strokeLinecap="round" />
    </G>
  ),
  helmet,
};

export const ART: Record<Mascot, MascotArt> = { biker, bikeress };
