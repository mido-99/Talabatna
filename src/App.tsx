import { strings } from '../shared/strings';

export function App() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-[#1c2a5e] px-6 text-center text-[#f7f1e3]">
      <h1 className="text-5xl font-black">{strings.appName}</h1>
      <p className="text-xl font-medium">{strings.greeting}</p>
    </main>
  );
}
