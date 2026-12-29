import type { Photo } from "@/types/photo";

interface PlateSeed {
  id: string;
  title: string;
  album: string;
  width: number;
  height: number;
  dominantColor: string;
  palette: [string, string, string, string];
  motif:
    | "horizon"
    | "monolith"
    | "ridge"
    | "arch"
    | "tidal"
    | "alley"
    | "window";
  lens: string;
  focalLength: string;
  aperture: string;
  shutter: string;
  iso: number;
  takenAt: string;
  private?: boolean;
}

function buildArtPlateUri(seed: PlateSeed): string {
  const { width, height, palette, motif } = seed;
  const [sky, mid, shadow, highlight] = palette;
  const vw = 900;
  const vh = Math.round((900 * height) / width);

  let composition = "";
  switch (motif) {
    case "horizon":
      composition = `
        <rect width="${vw}" height="${vh}" fill="url(#bg)"/>
        <circle cx="${vw * 0.68}" cy="${vh * 0.36}" r="${Math.min(vw, vh) * 0.11}" fill="${highlight}" opacity="0.82"/>
        <path d="M0 ${vh * 0.62} Q ${vw * 0.35} ${vh * 0.58}, ${vw * 0.65} ${vh * 0.63} T ${vw} ${vh * 0.61} L ${vw} ${vh} L 0 ${vh} Z" fill="${shadow}" opacity="0.88"/>
        <line x1="0" y1="${vh * 0.62}" x2="${vw}" y2="${vh * 0.62}" stroke="${highlight}" stroke-opacity="0.35" stroke-width="1.5"/>
      `;
      break;
    case "monolith":
      composition = `
        <rect width="${vw}" height="${vh}" fill="url(#bg)"/>
        <polygon points="${vw * 0.18},${vh} ${vw * 0.36},${vh * 0.18} ${vw * 0.58},${vh * 0.18} ${vw * 0.58},${vh}" fill="${shadow}" opacity="0.92"/>
        <polygon points="${vw * 0.58},${vh * 0.18} ${vw * 0.72},${vh * 0.24} ${vw * 0.72},${vh} ${vw * 0.58},${vh}" fill="${mid}" opacity="0.78"/>
        <polygon points="0,${vh * 0.74} ${vw * 0.36},${vh * 0.18} ${vw * 0.18},${vh}" fill="${highlight}" opacity="0.22"/>
      `;
      break;
    case "ridge":
      composition = `
        <rect width="${vw}" height="${vh}" fill="url(#bg)"/>
        <path d="M0 ${vh * 0.58} L ${vw * 0.22} ${vh * 0.44} L ${vw * 0.48} ${vh * 0.52} L ${vw * 0.76} ${vh * 0.37} L ${vw} ${vh * 0.49} L ${vw} ${vh} L 0 ${vh} Z" fill="${mid}" opacity="0.62"/>
        <path d="M0 ${vh * 0.72} L ${vw * 0.31} ${vh * 0.60} L ${vw * 0.63} ${vh * 0.68} L ${vw} ${vh * 0.57} L ${vw} ${vh} L 0 ${vh} Z" fill="${shadow}" opacity="0.92"/>
      `;
      break;
    case "arch":
      composition = `
        <rect width="${vw}" height="${vh}" fill="url(#bg)"/>
        <rect x="${vw * 0.12}" y="${vh * 0.12}" width="${vw * 0.76}" height="${vh * 0.88}" fill="${mid}" opacity="0.34"/>
        <path d="M ${vw * 0.26} ${vh} L ${vw * 0.26} ${vh * 0.44} A ${vw * 0.24} ${vw * 0.24} 0 0 1 ${vw * 0.74} ${vh * 0.44} L ${vw * 0.74} ${vh} Z" fill="${shadow}" opacity="0.88"/>
        <path d="M ${vw * 0.33} ${vh} L ${vw * 0.33} ${vh * 0.46} A ${vw * 0.17} ${vw * 0.17} 0 0 1 ${vw * 0.67} ${vh * 0.46} L ${vw * 0.67} ${vh} Z" fill="${highlight}" opacity="0.45"/>
      `;
      break;
    case "tidal":
      composition = `
        <rect width="${vw}" height="${vh}" fill="url(#bg)"/>
        <rect x="0" y="${vh * 0.56}" width="${vw}" height="${vh * 0.44}" fill="${mid}" opacity="0.58"/>
        <ellipse cx="${vw * 0.5}" cy="${vh * 0.78}" rx="${vw * 0.38}" ry="${vh * 0.035}" fill="${highlight}" opacity="0.38"/>
        <rect x="${vw * 0.44}" y="${vh * 0.47}" width="${vw * 0.018}" height="${vh * 0.19}" fill="${shadow}"/>
        <rect x="${vw * 0.51}" y="${vh * 0.50}" width="${vw * 0.014}" height="${vh * 0.15}" fill="${shadow}" opacity="0.75"/>
      `;
      break;
    case "alley":
      composition = `
        <rect width="${vw}" height="${vh}" fill="url(#bg)"/>
        <polygon points="0,0 ${vw * 0.38},${vh * 0.30} ${vw * 0.38},${vh * 0.85} 0,${vh}" fill="${shadow}" opacity="0.94"/>
        <polygon points="${vw},0 ${vw * 0.64},${vh * 0.28} ${vw * 0.64},${vh * 0.85} ${vw},${vh}" fill="${mid}" opacity="0.82"/>
        <polygon points="${vw * 0.38},${vh * 0.85} ${vw * 0.64},${vh * 0.85} ${vw},${vh} 0,${vh}" fill="${shadow}" opacity="0.72"/>
        <circle cx="${vw * 0.51}" cy="${vh * 0.76}" r="${vw * 0.032}" fill="${highlight}" opacity="0.76"/>
      `;
      break;
    case "window":
      composition = `
        <rect width="${vw}" height="${vh}" fill="${shadow}"/>
        <polygon points="${vw * 0.28},${vh * 0.16} ${vw * 0.62},${vh * 0.16} ${vw * 0.86},${vh * 0.92} ${vw * 0.14},${vh * 0.92}" fill="url(#bg)" opacity="0.88"/>
        <rect x="${vw * 0.44}" y="${vh * 0.16}" width="${vw * 0.02}" height="${vh * 0.76}" fill="${shadow}" opacity="0.75"/>
        <rect x="${vw * 0.22}" y="${vh * 0.50}" width="${vw * 0.58}" height="${vw * 0.02}" fill="${shadow}" opacity="0.75"/>
      `;
      break;
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${vw} ${vh}" width="${vw}" height="${vh}">
    <defs>
      <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="${sky}"/>
        <stop offset="55%" stop-color="${mid}"/>
        <stop offset="100%" stop-color="${shadow}"/>
      </linearGradient>
      <filter id="grain">
        <feTurbulence type="fractalNoise" baseFrequency="0.75" numOctaves="2" stitchTiles="stitch"/>
        <feColorMatrix type="saturate" values="0"/>
        <feComponentTransfer><feFuncA type="linear" slope="0.065"/></feComponentTransfer>
      </filter>
    </defs>
    ${composition}
    <rect width="${vw}" height="${vh}" filter="url(#grain)"/>
  </svg>`;

  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

const SEEDS: PlateSeed[] = [
  {
    id: "d3k-01-salt",
    title: "Salt Marsh First Light",
    album: "Featured",
    width: 3872,
    height: 2592,
    dominantColor: "#C8BBA6",
    palette: ["#EAE0CF", "#C8BBA6", "#33312C", "#F6EFE2"],
    motif: "tidal",
    lens: "AF-S DX NIKKOR 35mm f/1.8G",
    focalLength: "35mm",
    aperture: "f/2.8",
    shutter: "1/500s",
    iso: 100,
    takenAt: "2026-11-18T06:42:10Z",
  },
  {
    id: "d3k-02-atrium",
    title: "Concrete Atrium Study IV",
    album: "Featured",
    width: 2592,
    height: 3872,
    dominantColor: "#7E7A70",
    palette: ["#D5CFC3", "#7E7A70", "#1E201D", "#F2EDE1"],
    motif: "monolith",
    lens: "AF-S DX NIKKOR 35mm f/1.8G",
    focalLength: "35mm",
    aperture: "f/2.2",
    shutter: "1/250s",
    iso: 200,
    takenAt: "2026-11-14T15:18:44Z",
  },
  {
    id: "d3k-03-ridge",
    title: "Before the Inversion Lifts",
    album: "Featured",
    width: 3840,
    height: 2160,
    dominantColor: "#8E938D",
    palette: ["#D9DDD6", "#8E938D", "#252B27", "#F2F0E8"],
    motif: "ridge",
    lens: "AF-S DX 18-55mm f/3.5-5.6G VR",
    focalLength: "55mm",
    aperture: "f/8",
    shutter: "1/160s",
    iso: 100,
    takenAt: "2026-11-09T07:05:19Z",
  },
  {
    id: "d3k-04-passage",
    title: "Rain-Washed Passage, 19:10",
    album: "Street",
    width: 2800,
    height: 3500,
    dominantColor: "#4F534E",
    palette: ["#9EA098", "#4F534E", "#161916", "#DFD7C4"],
    motif: "alley",
    lens: "AF-S DX NIKKOR 35mm f/1.8G",
    focalLength: "35mm",
    aperture: "f/1.8",
    shutter: "1/80s",
    iso: 800,
    takenAt: "2026-11-02T19:10:03Z",
  },
  {
    id: "d3k-05-colonnade",
    title: "Limestone Colonnade",
    album: "Monochrome",
    width: 3872,
    height: 2592,
    dominantColor: "#5C5C58",
    palette: ["#D8D7D2", "#5C5C58", "#121312", "#F5F4EF"],
    motif: "arch",
    lens: "AF-S DX 18-55mm f/3.5-5.6G VR",
    focalLength: "24mm",
    aperture: "f/5.6",
    shutter: "1/320s",
    iso: 200,
    takenAt: "2026-10-27T11:24:51Z",
  },
  {
    id: "d3k-06-amber",
    title: "Low Tide Amber Horizon",
    album: "Golden Hour",
    width: 3872,
    height: 2592,
    dominantColor: "#C59D6E",
    palette: ["#EAD0AC", "#C59D6E", "#34271B", "#F9E7C8"],
    motif: "horizon",
    lens: "AF-S DX NIKKOR 35mm f/1.8G",
    focalLength: "35mm",
    aperture: "f/4",
    shutter: "1/640s",
    iso: 100,
    takenAt: "2026-10-21T17:41:12Z",
  },
  {
    id: "d3k-07-northlight",
    title: "North Studio Casement",
    album: "Featured",
    width: 2800,
    height: 3500,
    dominantColor: "#656159",
    palette: ["#DDD6C8", "#656159", "#171815", "#F5EFE3"],
    motif: "window",
    lens: "AF-S DX NIKKOR 35mm f/1.8G",
    focalLength: "35mm",
    aperture: "f/2",
    shutter: "1/125s",
    iso: 400,
    takenAt: "2026-10-16T14:09:30Z",
  },
  {
    id: "d3k-08-silver",
    title: "Silver Gelatin Walk",
    album: "Monochrome",
    width: 2592,
    height: 3872,
    dominantColor: "#424340",
    palette: ["#BEBEB9", "#424340", "#0F100F", "#ECECE7"],
    motif: "alley",
    lens: "AF-S DX NIKKOR 35mm f/1.8G",
    focalLength: "35mm",
    aperture: "f/2.5",
    shutter: "1/200s",
    iso: 400,
    takenAt: "2026-10-11T16:52:08Z",
  },
  {
    id: "d3k-09-overpass",
    title: "Westbound Overpass Dusk",
    album: "Golden Hour",
    width: 3840,
    height: 2160,
    dominantColor: "#B78F65",
    palette: ["#E5C399", "#B78F65", "#29211A", "#F6DEC0"],
    motif: "ridge",
    lens: "AF-S DX 18-55mm f/3.5-5.6G VR",
    focalLength: "42mm",
    aperture: "f/5.6",
    shutter: "1/250s",
    iso: 200,
    takenAt: "2026-10-04T18:03:22Z",
  },
  {
    id: "d3k-10-foundry",
    title: "Old Foundry Stairwell",
    album: "Street",
    width: 3872,
    height: 2592,
    dominantColor: "#757269",
    palette: ["#CBC4B6", "#757269", "#1B1B18", "#EAE4D6"],
    motif: "window",
    lens: "AF-S DX 18-55mm f/3.5-5.6G VR",
    focalLength: "18mm",
    aperture: "f/3.5",
    shutter: "1/60s",
    iso: 800,
    takenAt: "2026-09-29T17:19:05Z",
  },
  {
    id: "d3k-11-breakwater",
    title: "Breakwater Pilings",
    album: "Featured",
    width: 3872,
    height: 2592,
    dominantColor: "#9A978E",
    palette: ["#DFDCD3", "#9A978E", "#242522", "#F5F2EA"],
    motif: "tidal",
    lens: "AF-S DX 18-55mm f/3.5-5.6G VR",
    focalLength: "50mm",
    aperture: "f/7.1",
    shutter: "1/400s",
    iso: 100,
    takenAt: "2026-09-22T07:31:40Z",
  },
  {
    id: "d3k-12-arcade",
    title: "Mercer Street Arcade",
    album: "Street",
    width: 2800,
    height: 3500,
    dominantColor: "#7D766B",
    palette: ["#D3C9B8", "#7D766B", "#1F1D19", "#F0E7D5"],
    motif: "arch",
    lens: "AF-S DX NIKKOR 35mm f/1.8G",
    focalLength: "35mm",
    aperture: "f/2.8",
    shutter: "1/320s",
    iso: 200,
    takenAt: "2026-09-15T13:12:14Z",
  },
  {
    id: "d3k-13-granite",
    title: "Granite Facade at Noon",
    album: "Monochrome",
    width: 3872,
    height: 2592,
    dominantColor: "#505250",
    palette: ["#C8C9C6", "#505250", "#101210", "#F0F0EC"],
    motif: "monolith",
    lens: "AF-S DX 18-55mm f/3.5-5.6G VR",
    focalLength: "28mm",
    aperture: "f/8",
    shutter: "1/500s",
    iso: 100,
    takenAt: "2026-09-08T12:04:55Z",
  },
  {
    id: "d3k-14-estuary",
    title: "Estuary Last Ember",
    album: "Golden Hour",
    width: 3840,
    height: 2160,
    dominantColor: "#B28B67",
    palette: ["#E2C099", "#B28B67", "#261E17", "#F7DFBE"],
    motif: "horizon",
    lens: "AF-S DX NIKKOR 35mm f/1.8G",
    focalLength: "35mm",
    aperture: "f/2.2",
    shutter: "1/160s",
    iso: 200,
    takenAt: "2026-09-01T18:48:33Z",
  },
  {
    id: "d3k-priv-01-study",
    title: "Darkroom Proof Study I",
    album: "Darkroom Proofs",
    width: 3872,
    height: 2592,
    dominantColor: "#484742",
    palette: ["#B5B0A4", "#484742", "#121310", "#EDE6D8"],
    motif: "window",
    lens: "AF-S DX NIKKOR 35mm f/1.8G",
    focalLength: "35mm",
    aperture: "f/1.8",
    shutter: "1/60s",
    iso: 800,
    takenAt: "2026-11-18T21:14:10Z",
    private: true,
  },
  {
    id: "d3k-priv-02-study",
    title: "Private Contact Frame II",
    album: "Private Study",
    width: 2592,
    height: 3872,
    dominantColor: "#635E56",
    palette: ["#CBC3B6", "#635E56", "#161614", "#EFE8DA"],
    motif: "arch",
    lens: "AF-S DX NIKKOR 35mm f/1.8G",
    focalLength: "35mm",
    aperture: "f/2.2",
    shutter: "1/125s",
    iso: 400,
    takenAt: "2026-11-15T19:42:05Z",
    private: true,
  },
  {
    id: "d3k-priv-03-study",
    title: "Silver Negatives Vault III",
    album: "Darkroom Proofs",
    width: 2800,
    height: 3500,
    dominantColor: "#545653",
    palette: ["#C6C7C2", "#545653", "#111311", "#F2F1EC"],
    motif: "monolith",
    lens: "AF-S DX 18-55mm f/3.5-5.6G VR",
    focalLength: "32mm",
    aperture: "f/4.5",
    shutter: "1/100s",
    iso: 400,
    takenAt: "2026-11-10T22:08:40Z",
    private: true,
  },
];

export const MOCK_CATALOG: Photo[] = SEEDS.map((seed) => {
  const plateUri = buildArtPlateUri(seed);
  const isPrivate = Boolean(seed.private);
  return {
    id: seed.id,
    title: seed.title,
    album: seed.album,
    featured: !isPrivate && seed.album === "Featured",
    private: isPrivate,
    width: seed.width,
    height: seed.height,
    aspectRatio: Number((seed.width / seed.height).toFixed(6)),
    dominantColor: seed.dominantColor,
    thumbUrl: plateUri,
    previewUrl: plateUri,
    originalUrl: plateUri,
    exif: {
      camera: "NIKON D3000",
      lens: seed.lens,
      focalLength: seed.focalLength,
      aperture: seed.aperture,
      shutter: seed.shutter,
      iso: seed.iso,
      takenAt: seed.takenAt,
    },
  };
});
