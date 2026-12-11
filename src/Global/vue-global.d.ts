import type VueRouter, { Route } from "vue-router"

declare module "vue/types/vue" {
    interface Vue {
        $route: Route
        $router: VueRouter
    }
    interface VueConstructor {
        $route: Route
        $router: VueRouter
    }
}
