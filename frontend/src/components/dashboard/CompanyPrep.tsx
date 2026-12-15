"use client"

import { Building2, Lock } from "lucide-react"

export default function CompanyPrep() {
  return (
    <div className="group relative rounded-2xl border border-zinc-200 dark:border-white/[0.06] bg-white dark:bg-[#0f0f23]/80 backdrop-blur-xl overflow-hidden transition-all duration-500 hover:border-violet-300 dark:hover:border-violet-500/20 hover:shadow-lg hover:shadow-violet-500/5 dark:hover:shadow-violet-500/10 hover:-translate-y-[2px]">
      <div className="absolute -top-12 -right-12 h-32 w-32 rounded-full bg-teal-500 opacity-0 blur-3xl transition-opacity duration-500 group-hover:opacity-20 dark:group-hover:opacity-30" />
      {/* Header */}
      <div className="flex items-center justify-between p-5 border-b border-zinc-100 dark:border-white/[0.06]">
        <div className="flex items-center gap-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-teal-500 to-cyan-500">
            <Building2 className="h-4 w-4 text-white" />
          </div>
          <h3 className="font-semibold text-zinc-900 dark:text-white text-sm">Company Prep</h3>
        </div>
        <span className="text-[10px] px-2 py-0.5 rounded-full bg-teal-50 dark:bg-teal-500/10 text-teal-600 dark:text-teal-400 font-medium">
          Coming Soon
        </span>
      </div>

      {/* Placeholder */}
      <div className="p-5">
        <div className="relative rounded-xl border border-zinc-100 dark:border-white/[0.04] bg-zinc-50 dark:bg-white/[0.02] p-6 text-center">
          {/* Fake company logos */}
          <div className="flex items-center justify-center gap-3 mb-4">
            {["G", "M", "A", "F", "N"].map((letter, i) => (
              <div
                key={i}
                className="h-10 w-10 rounded-xl bg-zinc-100 dark:bg-white/[0.04] border border-zinc-200 dark:border-white/[0.06] flex items-center justify-center text-sm font-bold text-zinc-400 dark:text-zinc-600"
              >
                {letter}
              </div>
            ))}
          </div>

          {/* Overlay */}
          <div className="absolute inset-0 rounded-xl bg-white/60 dark:bg-[#0f0f23]/60 backdrop-blur-[2px] flex flex-col items-center justify-center">
            <div className="h-10 w-10 rounded-xl bg-zinc-100 dark:bg-white/[0.06] flex items-center justify-center mb-3">
              <Lock className="h-5 w-5 text-zinc-400 dark:text-zinc-500" />
            </div>
            <p className="text-sm font-medium text-zinc-500 dark:text-zinc-400">
              Company-specific prep coming soon
            </p>
            <p className="text-xs text-zinc-400 dark:text-zinc-600 mt-1">
              Targeted preparation for top tech companies
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}
