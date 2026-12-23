// 测试运行器钩子：让 Node 能直接加载 assets/scripts 下的 Cocos 脚本（TypeScript + 装饰器），
// 并把 'cc' 模块重定向到 Test/mocks/cc.mjs 中的引擎替身。
import { existsSync, readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';

const here = path.dirname(fileURLToPath(import.meta.url));
const ccMockUrl = pathToFileURL(path.join(here, 'mocks', 'cc.mjs')).href;

registerHooks({
    resolve(specifier, context, nextResolve) {
        if (specifier === 'cc') {
            return { url: ccMockUrl, shortCircuit: true };
        }
        // 脚本内部使用无扩展名的相对导入（如 './ConfigLoader'），补全为 .ts
        if (
            context.parentURL &&
            (specifier.startsWith('./') || specifier.startsWith('../')) &&
            path.extname(specifier) === ''
        ) {
            const candidate = fileURLToPath(new URL(`${specifier}.ts`, context.parentURL));
            if (existsSync(candidate)) {
                return { url: pathToFileURL(candidate).href, shortCircuit: true };
            }
        }
        return nextResolve(specifier, context);
    },
    load(url, context, nextLoad) {
        if (url.startsWith('file://') && url.endsWith('.ts')) {
            const filePath = fileURLToPath(url);
            const source = readFileSync(filePath, 'utf8');
            const output = ts.transpileModule(source, {
                fileName: filePath,
                compilerOptions: {
                    target: ts.ScriptTarget.ES2022,
                    module: ts.ModuleKind.ESNext,
                    experimentalDecorators: true,
                    useDefineForClassFields: false,
                },
            }).outputText;
            return { format: 'module', source: output, shortCircuit: true };
        }
        return nextLoad(url, context);
    },
});
