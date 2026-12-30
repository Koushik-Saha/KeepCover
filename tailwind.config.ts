import type { Config } from "tailwindcss";

// Colors chosen for WCAG AA contrast on white (>= 4.5:1 for body text).
const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        brand: {
          50: "#eef6f3",
          100: "#d5ebe3",
          600: "#0f6b52", // 6.3:1 on white
          700: "#0b5642", // 8.4:1 on white
          800: "#08402f",
        },
        ink: {
          DEFAULT: "#1a1f1d", // body text
          muted: "#4a5350", // 7.9:1 on white
        },
        warn: { 50: "#fff7e6", 700: "#8a4b00", 800: "#6b3a00" },
        danger: { 50: "#fdecec", 700: "#b42318" },
        ok: { 50: "#e9f7ef", 700: "#146c2e" },
      },
      fontSize: {
        base: ["1.0625rem", { lineHeight: "1.6" }],
      },
      minHeight: { tap: "48px" },
      minWidth: { tap: "48px" },
    },
  },
  plugins: [],
};

export default config;
