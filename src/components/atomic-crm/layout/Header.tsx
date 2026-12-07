import {
  Calendar,
  Import,
  Lock,
  Settings,
  ShieldAlert,
  User,
  Users,
} from "lucide-react";
import { CanAccess, useTranslate, useUserMenu } from "ra-core";
import { Link, matchPath, useLocation } from "react-router";
import { RefreshButton } from "@/components/admin/refresh-button";
import { ThemeModeToggle } from "@/components/admin/theme-mode-toggle";
import { UserMenu } from "@/components/admin/user-menu";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import { useConfigurationContext } from "../root/ConfigurationContext";
import { usePeriodContext } from "../root/PeriodContext";
import { GlobalSearchButton } from "../search/GlobalSearchButton";

const Header = () => {
  const { darkModeLogo, title } = useConfigurationContext();
  const { periods, selectedPeriod, setSelectedPeriod, isSelectedPeriodClosed } =
    usePeriodContext();
  const location = useLocation();
  const translate = useTranslate();

  let currentPath: string | boolean = "/";
  if (matchPath("/", location.pathname)) {
    currentPath = "/";
  } else if (matchPath("/contacts/*", location.pathname)) {
    currentPath = "/contacts";
  } else if (matchPath("/companies/*", location.pathname)) {
    currentPath = "/companies";
  } else if (matchPath("/deals/*", location.pathname)) {
    currentPath = "/deals";
  } else if (matchPath("/reports/*", location.pathname)) {
    currentPath = "/reports";
  } else {
    currentPath = false;
  }

  return (
    <>
      <nav className="grow">
        <header className="bg-cuc-gradient text-white shadow-sm">
          <div className="px-4">
            <div className="flex justify-between items-center flex-1">
              <Link
                to="/"
                className="flex items-center gap-2.5 text-white no-underline"
              >
                <img className="h-7" src={darkModeLogo} alt={title} />
                <h1 className="text-lg font-bold tracking-tight">{title}</h1>
              </Link>
              <div>
                <nav className="flex">
                  <NavigationTab
                    label={translate("ra.page.dashboard")}
                    to="/"
                    isActive={currentPath === "/"}
                  />
                  <NavigationTab
                    label={translate("resources.contacts.name", {
                      smart_count: 2,
                    })}
                    to="/contacts"
                    isActive={currentPath === "/contacts"}
                  />
                  <NavigationTab
                    label={translate("resources.companies.name", {
                      smart_count: 2,
                    })}
                    to="/companies"
                    isActive={currentPath === "/companies"}
                  />
                  <NavigationTab
                    label={translate("resources.deals.name", {
                      smart_count: 2,
                    })}
                    to="/deals"
                    isActive={currentPath === "/deals"}
                  />
                  <NavigationTab
                    label="Consolidado"
                    to="/reports"
                    isActive={currentPath === "/reports"}
                  />
                </nav>
              </div>
              <div className="flex items-center gap-1.5">
                <div
                  className="hidden md:flex items-center gap-1.5 rounded-md bg-white/15 px-2 py-1 text-xs text-white"
                  title="Periodo académico activo"
                >
                  {isSelectedPeriodClosed ? (
                    <Lock className="h-3.5 w-3.5 shrink-0" />
                  ) : (
                    <Calendar className="h-3.5 w-3.5 shrink-0" />
                  )}
                  <Select
                    value={selectedPeriod}
                    onValueChange={(val) => {
                      if (val) setSelectedPeriod(val);
                    }}
                  >
                    <SelectTrigger
                      aria-label="Periodo activo"
                      className="h-auto w-auto gap-1 border-0 bg-transparent p-0 text-xs font-medium text-white shadow-none focus-visible:ring-0 [&_svg]:text-white/80"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="rounded-xl shadow-md">
                      {periods.map((p) => (
                        <SelectItem
                          key={p.code}
                          value={p.code}
                          className="rounded-md text-xs"
                        >
                          {p.code}
                          {p.status === "closed" ? " (Cerrado)" : ""}
                        </SelectItem>
                      ))}
                      <SelectItem value="all" className="rounded-md text-xs">
                        Todos
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <GlobalSearchButton />
                <div className="flex items-center [&_button]:text-white [&_button:hover]:bg-white/15 [&_button:hover]:text-white">
                  <ThemeModeToggle />
                  <RefreshButton />
                </div>
                <UserMenu>
                  <ProfileMenu />
                  <CanAccess resource="sales" action="list">
                    <UsersMenu />
                  </CanAccess>
                  <CanAccess resource="configuration" action="edit">
                    <SettingsMenu />
                    <PeriodsMenu />
                  </CanAccess>
                  <CanAccess resource="deletion_requests" action="list">
                    <DeletionRequestsMenuItem />
                  </CanAccess>
                  <ImportFromJsonMenuItem />
                </UserMenu>
              </div>
            </div>
          </div>
        </header>
      </nav>
    </>
  );
};

const NavigationTab = ({
  label,
  to,
  isActive,
}: {
  label: string;
  to: string;
  isActive: boolean;
}) => (
  <Link
    to={to}
    className={`px-6 py-3 text-sm font-medium transition-colors border-b-2 ${
      isActive
        ? "text-white font-semibold border-[#FCD116]"
        : "text-white/80 border-transparent hover:text-white hover:border-white/40"
    }`}
  >
    {label}
  </Link>
);

const UsersMenu = () => {
  const translate = useTranslate();
  const userMenuContext = useUserMenu();
  if (!userMenuContext) {
    throw new Error("<UsersMenu> must be used inside <UserMenu?");
  }
  return (
    <DropdownMenuItem
      onClick={userMenuContext.onClose}
      render={<Link to="/sales" className="flex items-center gap-2" />}
    >
      <Users />
      {translate("resources.sales.name", { smart_count: 2 })}
    </DropdownMenuItem>
  );
};

const ProfileMenu = () => {
  const translate = useTranslate();
  const userMenuContext = useUserMenu();
  if (!userMenuContext) {
    throw new Error("<ProfileMenu> must be used inside <UserMenu?");
  }
  return (
    <DropdownMenuItem
      onClick={userMenuContext.onClose}
      render={<Link to="/profile" className="flex items-center gap-2" />}
    >
      <User />
      {translate("crm.profile.title")}
    </DropdownMenuItem>
  );
};

const SettingsMenu = () => {
  const translate = useTranslate();
  const userMenuContext = useUserMenu();
  if (!userMenuContext) {
    throw new Error("<SettingsMenu> must be used inside <UserMenu>");
  }
  return (
    <DropdownMenuItem
      onClick={userMenuContext.onClose}
      render={<Link to="/settings" className="flex items-center gap-2" />}
    >
      <Settings />
      {translate("crm.settings.title")}
    </DropdownMenuItem>
  );
};

const PeriodsMenu = () => {
  const userMenuContext = useUserMenu();
  if (!userMenuContext) {
    throw new Error("<PeriodsMenu> must be used inside <UserMenu>");
  }
  return (
    <DropdownMenuItem
      onClick={userMenuContext.onClose}
      render={<Link to="/periods" className="flex items-center gap-2" />}
    >
      <Calendar />
      Periodos
    </DropdownMenuItem>
  );
};

const DeletionRequestsMenuItem = () => {
  const userMenuContext = useUserMenu();
  if (!userMenuContext) {
    throw new Error(
      "<DeletionRequestsMenuItem> must be used inside <UserMenu>",
    );
  }
  return (
    <DropdownMenuItem
      onClick={userMenuContext.onClose}
      render={
        <Link to="/deletion-requests" className="flex items-center gap-2" />
      }
    >
      <ShieldAlert />
      Solicitudes de eliminación
    </DropdownMenuItem>
  );
};

const ImportFromJsonMenuItem = () => {
  const translate = useTranslate();
  const userMenuContext = useUserMenu();
  if (!userMenuContext) {
    throw new Error("<ImportFromJsonMenuItem> must be used inside <UserMenu>");
  }
  return (
    <DropdownMenuItem
      onClick={userMenuContext.onClose}
      render={<Link to="/import" className="flex items-center gap-2" />}
    >
      <Import />
      {translate("crm.header.import_data")}
    </DropdownMenuItem>
  );
};

export default Header;
