import * as React from "react";
import { Notification } from "@/components/admin/notification";
import { useConfigurationContext } from "@/components/atomic-crm/root/ConfigurationContext";
import cucHorizontalLogo from "@/components/atomic-crm/root/logos/logo_cuc_horizontal_dark.svg";

export const Layout = ({ children }: React.PropsWithChildren) => {
  const { darkModeLogo, title } = useConfigurationContext();

  return (
    <div className="min-h-screen flex">
      <div className="container relative grid flex-col items-center justify-center sm:max-w-none lg:grid-cols-2 lg:px-0">
        <div className="relative hidden h-full flex-col justify-between p-12 text-white dark:border-r lg:flex overflow-hidden">
          <div className="absolute inset-0 bg-cuc-gradient" />
          <div className="relative z-20 flex items-center text-lg font-medium">
            <img className="h-7 mr-2.5" src={darkModeLogo} alt={title} />
            <span className="font-bold tracking-tight">{title}</span>
          </div>
          <div className="relative z-20 my-auto flex items-stretch gap-6 pl-2">
            <div className="w-1.5 rounded-full bg-white shrink-0" />
            <div className="space-y-2 py-2">
              <h2 className="text-4xl font-bold leading-tight tracking-tight text-white">
                {title}
              </h2>
            </div>
          </div>
          <div className="relative z-20 flex justify-end">
            <img
              className="h-10 opacity-95"
              src={cucHorizontalLogo}
              alt="CUC Universidad de la Costa"
            />
          </div>
        </div>
        <div className="lg:p-8">
          <div className="mx-auto flex w-full flex-col justify-center space-y-6 sm:w-[350px]">
            {children}
          </div>
        </div>
      </div>
      <Notification />
    </div>
  );
};
