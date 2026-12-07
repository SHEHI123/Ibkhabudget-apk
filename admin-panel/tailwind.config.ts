import type { Config } from "tailwindcss";

const config: Config = {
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
          deepHover: "#0E2F23",
          emerald: "#16A36A",
          emeraldLight: "#DCFCE7",
          bg: "#F4F7F5",
          border: "#E2EAE5",
          text: "#18231D",
          muted: "#5A6B62"
        }
      }
    }
  },
  plugins: []
};

export default config;
