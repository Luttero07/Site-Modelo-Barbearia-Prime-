import { ClerkProvider } from "@clerk/nextjs";
import { ConvexClientProvider } from "@/components/ConvexClientProvider";
import { Shell } from "@/components/Shell";
import "./globals.css";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Barbearia Prime | Agendamento Online",
  description: "Agende seu horário online na Barbearia Prime. Escolha os serviços desejados, veja o valor total e pague por Pix ou diretamente no estabelecimento.",
  icons: {
    icon: "/icon.png",
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body>
        <ClerkProvider>
          <ConvexClientProvider>
            <Shell>
              {children}
            </Shell>
          </ConvexClientProvider>
        </ClerkProvider>
      </body>
    </html>
  );
}
