import { redirect } from 'next/navigation';

// Stage 2 will send signed-out visitors to /login and route by role.
export default function Home() {
  redirect('/dashboard');
}
