'use client'

import { useUser, SignInButton, UserButton } from '@clerk/nextjs'

export function NavAuth() {
  const { isSignedIn, isLoaded } = useUser()

  if (!isLoaded) return null

  if (isSignedIn) {
    return <UserButton />
  }

  return (
    <SignInButton mode="modal">
      <button className="clerk-sign-up-btn">Entrar</button>
    </SignInButton>
  )
}
