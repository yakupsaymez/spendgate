// Slice 24 seal drill: what `docker compose config --format json` (every profile) may contain. Read
// before each compose command; one problem and nothing starts. It is an allow list of keys too, so a
// setting this file does not know (privileged, network_mode, container_name, …) is refused.
import { join } from "node:path";
import { BINDS, COMPOSE_VOLUMES, PROJECT, SERVICES, V2_IMAGE } from "./names.mjs";
import { isInside } from "./root.mjs";

const TOP_KEYS = ["name", "services", "networks", "volumes"];
const SERVICE_KEYS = [
  ...["build", "command", "depends_on", "entrypoint", "environment", "healthcheck", "image"],
  ...["init", "networks", "ports", "profiles", "pull_policy", "restart", "tmpfs", "volumes"],
];
const PORT_KEYS = ["mode", "host_ip", "target", "published", "protocol"];
const BIND_KEYS = ["type", "source", "target", "read_only", "bind"];
const VOLUME_KEYS = ["type", "source", "target", "read_only", "volume"];
const BUILD_KEYS = ["context", "dockerfile", "target"];

/** Keys with a value that are not on the list. */
const unknown = (object, allowed) =>
  Object.entries(object ?? {})
    .filter(([key, value]) => !allowed.includes(key) && value !== null && value !== false)
    .map(([key]) => key);

function portProblems(entry, allowed) {
  const published = String(entry.published ?? "");
  const out = unknown(entry, PORT_KEYS).map((key) => `port anahtarı ${key}`);
  if (entry.host_ip !== "127.0.0.1") {
    out.push(`port ${published} yalnız 127.0.0.1'e açılabilir (${entry.host_ip ?? "her arayüz"})`);
  }
  if (!Object.hasOwn(allowed, published) || allowed[published] !== entry.target) {
    out.push(`port ${published || "(rastgele)"} → ${entry.target} tabloda yok`);
  }
  if ((entry.protocol ?? "tcp") !== "tcp") out.push(`port ${published} tcp değil`);
  return out;
}

function mountProblems(entry, places) {
  if (entry.type === "volume") {
    const out = unknown(entry, VOLUME_KEYS).map((key) => `hacim anahtarı ${key}`);
    if (!COMPOSE_VOLUMES.includes(entry.source)) {
      out.push(`hacim ${entry.source ?? "(adsız)"} tabloda yok`);
    }
    return out;
  }
  if (entry.type !== "bind") return [`bağlama türü ${entry.type}`];
  const out = unknown(entry, BIND_KEYS).map((key) => `bağlama anahtarı ${key}`);
  out.push(...unknown(entry.bind, ["create_host_path"]).map((key) => `bağlama ayarı ${key}`));
  const rel = Object.keys(BINDS).find((path) => join(places.install, path) === entry.source);
  if (rel === undefined || !isInside(places.install, entry.source)) {
    out.push(`bağlama tabloda yok: ${entry.source}`);
  } else if (BINDS[rel] && entry.read_only !== true) {
    out.push(`bağlama salt okunur olmalı: ${rel}`);
  }
  return out;
}

function buildProblems(name, service, places) {
  const { build } = service;
  const out = unknown(build, BUILD_KEYS);
  if (build.context !== places.install) out.push(`context ${build.context}`);
  if ((build.dockerfile ?? "Dockerfile") !== "Dockerfile")
    out.push(`dockerfile ${build.dockerfile}`);
  if (build.target !== (name === "ops" ? "ops" : undefined)) out.push(`target ${build.target}`);
  if (service.image === V2_IMAGE) out.push("arşivdeki v2 imajının üstüne yazılır");
  return out.map((problem) => `derleme: ${problem}`);
}

/** Settings that would send something out of the drill: empty, or the drill's own container. */
const INSIDE = {
  BACKUP_S3_ENDPOINT: ["", "http://minio:9000"],
  HEARTBEAT_URL: [""],
  ALERT_SMTP_HOST: ["", "mailpit"],
};

/** Names only: a value may be a secret (HEARTBEAT_URL is one). */
function environmentProblems(environment) {
  if (environment === undefined || environment === null) return [];
  if (typeof environment !== "object" || Array.isArray(environment)) return ["ortam okunamadı"];
  return Object.entries(INSIDE)
    .filter(([name, allowed]) => !allowed.includes(environment[name] ?? ""))
    .map(([name]) => `ortam ${name} tatbikatın dışına çıkıyor`);
}

function serviceProblems(name, service, places) {
  if (!Object.hasOwn(SERVICES, name)) return ["servis tabloda yok"];
  const { images, ports } = SERVICES[name];
  const out = unknown(service, SERVICE_KEYS).map((key) => `izinsiz ayar ${key}`);
  if (!images.includes(service.image)) out.push(`imaj tabloda yok: ${service.image ?? "(adsız)"}`);
  if (service.build) out.push(...buildProblems(name, service, places));
  out.push(...environmentProblems(service.environment));
  for (const key of unknown(service.networks, ["default"])) out.push(`ağ ${key}`);
  for (const entry of service.ports ?? []) out.push(...portProblems(entry, ports));
  for (const entry of service.volumes ?? []) out.push(...mountProblems(entry, places));
  return out;
}

/** `kind` network or volume at the top level: the project's own name, no driver, never external. */
function ownedProblems(kind, entries, keys, allowed) {
  return Object.entries(entries ?? {}).flatMap(([key, value]) => {
    if (!keys.includes(key)) return [`${kind} ${key}: tabloda yok`];
    const out = unknown(value, allowed).map((setting) => `${kind} ${key}: izinsiz ayar ${setting}`);
    if (value?.name !== `${PROJECT}_${key}`) out.push(`${kind} ${key}: ad ${value?.name}`);
    return out;
  });
}

/** Throws with every problem found; the message holds names and paths, never environment values. */
export function assertComposeConfig(config, places) {
  const problems = [];
  if (config?.name !== PROJECT) problems.push(`proje adı ${config?.name}`);
  const top = Object.keys(config ?? {}).filter((k) => !TOP_KEYS.includes(k) && !/^x-/.test(k));
  problems.push(...top.map((key) => `izinsiz bölüm ${key}`));
  const services = Object.entries(config?.services ?? {});
  if (services.length === 0) problems.push("servis yok");
  for (const [name, service] of services) {
    problems.push(...serviceProblems(name, service, places).map((p) => `${name}: ${p}`));
  }
  const networks = config?.networks;
  problems.push(...ownedProblems("ağ", networks, ["default"], ["name", "ipam", "internal"]));
  if (Object.keys(networks?.default?.ipam ?? {}).length > 0) problems.push("ağ default: ipam");
  problems.push(...ownedProblems("hacim", config?.volumes, COMPOSE_VOLUMES, ["name"]));
  if (problems.length > 0) {
    throw new Error(`compose yapılandırması reddedildi:\n  ${problems.join("\n  ")}`);
  }
}
