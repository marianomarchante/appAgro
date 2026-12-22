const path = require("path");
const { spawnSync } = require("child_process");

const DEFAULT_REMOTE_URL = "https://github.com/marianomarchante/appAgro.git";
const TARGET_BRANCH = "main";
const rootDir = path.resolve(__dirname, "..").replace(/\\/g, "/");

function runGit(args) {
  return spawnSync("git", ["-c", `safe.directory=${rootDir}`, ...args], {
    cwd: rootDir,
    encoding: "utf8",
  });
}

function pad(n) {
  return String(n).padStart(2, "0");
}

function main() {
  const check = runGit(["rev-parse", "--is-inside-work-tree"]);
  if (check.status !== 0) {
    console.log("[GIT] Carpeta no inicializada como repositorio Git. Omitiendo backup.");
    process.exitCode = 1;
    return;
  }

  let remoteCheck = runGit(["remote", "get-url", "origin"]);
  if (remoteCheck.status !== 0) {
    console.log(`[GIT] Configurando remoto 'origin' -> ${DEFAULT_REMOTE_URL}...`);
    const addRemote = runGit(["remote", "add", "origin", DEFAULT_REMOTE_URL]);
    if (addRemote.status !== 0) {
      console.log("[GIT] No se pudo configurar el remoto 'origin':", (addRemote.stderr || "").trim());
      process.exitCode = 1;
      return;
    }
    remoteCheck = runGit(["remote", "get-url", "origin"]);
  }

  const branchRes = runGit(["rev-parse", "--abbrev-ref", "HEAD"]);
  const currentBranch =
    branchRes.status === 0 && (branchRes.stdout || "").trim() && (branchRes.stdout || "").trim() !== "HEAD"
      ? (branchRes.stdout || "").trim()
      : TARGET_BRANCH;

  const status = runGit(["status", "--porcelain"]);
  if (status.status !== 0) {
    console.log("[GIT] No se pudo consultar el estado de Git:", (status.stderr || "").trim());
    process.exitCode = 1;
    return;
  }

  const changedLines = (status.stdout || "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (changedLines.length > 0) {
    console.log(`[GIT] Detectados ${changedLines.length} fichero(s) modificado(s). Preparando respaldo...`);
    const addRes = runGit(["add", "-A"]);
    if (addRes.status !== 0) {
      console.log("[GIT] Error al preparar archivos:", (addRes.stderr || "").trim());
      process.exitCode = 1;
      return;
    }

    // Salvaguarda: asegurar que nunca se suben archivos .env con secretos
    const stagedRes = runGit(["diff", "--cached", "--name-only"]);
    const stagedFiles = (stagedRes.stdout || "")
      .split(/\r?\n/)
      .map((f) => f.trim())
      .filter(Boolean);
    const forbidden = stagedFiles.filter((f) => {
      const base = path.basename(f);
      return base === ".env" || base === ".env.local" || base === ".env.deploy" || /^\.env\..*\.local$/.test(base);
    });
    if (forbidden.length > 0) {
      console.log(`[GIT] [SEGURIDAD] Detectados archivos sensibles en staging (${forbidden.join(", ")}). Retirando...`);
      runGit(["reset", "HEAD", "--", ...forbidden]);
    }

    const now = new Date();
    const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(
      now.getHours()
    )}:${pad(now.getMinutes())}`;

    const commitRes = runGit([
      "commit",
      "-m",
      `deploy: actualizacion automatica AgroCopiloto (${stamp})`,
    ]);
    if (commitRes.status !== 0 && !String(commitRes.stdout).includes("nothing to commit")) {
      console.log("[GIT] Error al crear commit:", (commitRes.stderr || commitRes.stdout || "").trim());
      process.exitCode = 1;
      return;
    }
  } else {
    console.log("[GIT] No hay cambios locales nuevos sin confirmar.");
  }

  // Verificar si hay commits pendientes respecto a origin/<branch>
  const ahead = runGit(["rev-list", "--count", `origin/${currentBranch}..HEAD`]);
  const aheadCount = ahead.status === 0 ? Number((ahead.stdout || "0").trim()) || 0 : 1;

  if (aheadCount > 0 || changedLines.length > 0) {
    console.log(`[GIT] Subiendo cambios a GitHub (${(remoteCheck.stdout || "").trim()} -> ${currentBranch})...`);
    const pushRes = runGit(["push", "-u", "origin", currentBranch]);
    if (pushRes.status === 0) {
      console.log("[GIT] Copia de seguridad en GitHub completada correctamente.");
    } else {
      console.log(
        "[GIT] Aviso: no se pudo subir a GitHub ahora (el despliegue continuara igualmente):",
        (pushRes.stderr || pushRes.stdout || "").trim()
      );
      process.exitCode = 1;
    }
  } else {
    console.log(`[GIT] Repositorio ya sincronizado con GitHub (origin/${currentBranch}).`);
  }
}

main();
