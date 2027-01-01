import {existsSync} from "node:fs"
import {registerHooks} from "node:module"
import {fileURLToPath} from "node:url"

// 源码按现有打包约定使用无后缀相对导入；Node 直接跑 .ts 时补上 .ts 解析
registerHooks({
    resolve(specifier, context, nextResolve) {
        if (specifier.startsWith(".") && context.parentURL?.startsWith("file:")) {
            if (!/\.[a-z0-9]+$/i.test(specifier)) {
                const candidate = new URL(specifier + ".ts", context.parentURL)
                if (existsSync(fileURLToPath(candidate))) return nextResolve(specifier + ".ts", context)
            }
        }
        return nextResolve(specifier, context)
    },
})
