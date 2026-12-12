import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: "class",
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}"
  ],
  theme: {
    extend: {
      colors: {
        brand: {
          deep: "#123C2D",
          deepDark: "#0A241B",
          deepHover: "#0E2F23",
          emerald: "#16A36A",
          emeraldLight: "#34D399",
          emeraldContainer: "#D1FAE5",
          bg: "#F4F7F5",
          surface: "#FFFFFF",
          surfaceTint: "#E7EFEA",
          border: "#D3DFD8",
          text: "#18231D",
          muted: "#55665D",
          darkBg: "#0B1510",
          darkSurface: "#12211A",
          darkSurfaceVariant: "#1B2F25",
          darkBorder: "#284235",
          darkText: "#ECF4EE",
          darkMuted: "#9DB2A6",
          warning: "#D97706",
          danger: "#DC2626",
          info: "#0D9488"
        }
      },
      fontFamily: {
        display: ["var(--font-outfit)", "system-ui", "sans-serif"],
        sans: ["var(--font-jakarta)", "system-ui", "sans-serif"],
        mono: ["var(--font-mono)", "ui-monospace", "monospace"]
      }
    }
  },
  plugins: []
};

export default config;
