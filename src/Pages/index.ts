import VueRouter from "vue-router"
import vIndex from "../Pages/Index/Index.vue"
import type { VueConstructor } from "vue"

export function getRoutes() {
    return [
        {
            path: "/",
            name: "Index",
            component: vIndex,
        },
        {
            path: "/apps/ops/",
            redirect: "/",
        },
        {
            path: "*",
            redirect: "/",
        },
    ]
}

export function getPagesRouter(Vue: VueConstructor) {
    const routes = getRoutes()
    Vue.use(VueRouter)
    return new VueRouter({ mode: "history", routes })
}
