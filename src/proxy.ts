import { clerkMiddleware } from '@clerk/nextjs/server'

// O middleware do Clerk precisa rodar em todas as rotas para gerenciar a sessão.
// A proteção da rota /admin é feita diretamente em admin/page.tsx via useUser(),
// pois é mais confiável no ambiente de desenvolvimento com Turbopack.
export default clerkMiddleware()

export const config = {
  matcher: [
    '/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)',
    '/(api|trpc)(.*)',
  ],
}
