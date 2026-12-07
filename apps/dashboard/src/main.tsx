import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import React from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./styles.css";

const root = document.getElementById("root");
if (!root) throw new Error("대시보드를 표시할 요소를 찾을 수 없습니다.");
createRoot(root).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
