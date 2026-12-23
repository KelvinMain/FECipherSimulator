import React from "react";
import ReactDOM from "react-dom/client";
import { App } from "./App";
import { loadCardArtIndex } from "./cardArt";
import "./styles.css";

async function boot() {
  await loadCardArtIndex();
  ReactDOM.createRoot(document.getElementById("root")!).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  );
}

void boot();
