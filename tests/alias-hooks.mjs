import { statSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const rootDir = process.cwd();

function isFile(p) {
	try {
		return statSync(p).isFile();
	} catch {
		return false;
	}
}

export async function resolve(specifier, context, nextResolve) {
	if (specifier.startsWith("~~/")) {
		const subPath = specifier.slice(3);
		const candidates = [
			path.join(rootDir, subPath),
			path.join(rootDir, `${subPath}.ts`),
			path.join(rootDir, `${subPath}.js`),
			path.join(rootDir, subPath, "index.js"),
			path.join(rootDir, subPath, "index.ts"),
		];
		for (const candidate of candidates) {
			if (isFile(candidate)) {
				return nextResolve(pathToFileURL(candidate).href, context);
			}
		}
	}
	return nextResolve(specifier, context);
}
