import { build } from "esbuild";

/** Bundles a src module for the browser-like test environment, stubbing the SDK entry. */
export async function bundle<T = Record<string, any>>(path: string): Promise<T> {
  const result = await build({ entryPoints: [path], bundle: true, write: false, format: "esm", platform: "browser", loader: { ".css": "empty" },
    plugins: [{ name: "sdk-definition", setup(build) {
      build.onResolve({ filter: /^openclaw\/plugin-sdk\/control-ui$/ }, () => ({ path: "sdk", namespace: "test" }));
      build.onLoad({ filter: /.*/, namespace: "test" }, () => ({ contents: "export const defineControlUiPlugin = value => value" }));
    } }],
  });
  return import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString("base64")}`);
}
