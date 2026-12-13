import React from 'react';
import { RealPillSyncApp } from './components/RealPillSyncApp';

export default function App() {
  return (
    <div className="min-h-screen w-full bg-[#F6F7F5] flex justify-center text-[#111613] font-sans antialiased">
      <main className="w-full sm:max-w-md h-[100dvh] bg-[#F6F7F5] sm:border-x sm:border-[#E3E7E4] flex flex-col relative overflow-hidden">
        <RealPillSyncApp />
      </main>
    </div>
  );
}
