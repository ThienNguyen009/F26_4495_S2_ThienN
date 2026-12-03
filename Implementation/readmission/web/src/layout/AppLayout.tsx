import {
  Avatar,
  Group,
  Menu,
  ScrollArea,
  Switch,
  Text,
  Tooltip,
  UnstyledButton,
  useComputedColorScheme,
  useMantineColorScheme,
} from '@mantine/core'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { logout } from '../api/auth'
import { AppLogo } from '../components/AppLogo'
import { useUser } from '../components/userContext'
import classes from './AppLayout.module.css'
import { NAV } from './nav'

const iconProps = {
  width: 16,
  height: 16,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
} as const

const MoonIcon = () => (
  <svg {...iconProps} aria-hidden>
    <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
  </svg>
)

const SignOutIcon = () => (
  <svg {...iconProps} aria-hidden>
    <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" />
  </svg>
)

// Shared shell for signed-in pages: brand + tabs on top, page content below.
export function AppLayout() {
  const user = useUser()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const { setColorScheme } = useMantineColorScheme()
  const dark = useComputedColorScheme('light') === 'dark'
  const toggleColorScheme = () => setColorScheme(dark ? 'light' : 'dark')

  async function handleSignOut() {
    await logout()
    navigate('/login', { replace: true })
  }

  return (
    <>
      <Group component="header" className={classes.header} justify="space-between" wrap="nowrap" gap={0}>
        <span className={classes.brand}>
          <AppLogo />
          <span className={classes.brandText}>Discharge Risk Console</span>
        </span>
        <span className={classes.divider} aria-hidden />
        <ScrollArea
          type="never"
          style={{ flex: 1, alignSelf: 'stretch' }}
          classNames={{ viewport: classes.navViewport }}
        >
          <nav className={classes.nav} aria-label="Main">
            {NAV.map((item) => (
              <Tooltip
                key={item.to}
                label={item.hint}
                multiline
                w={240}
                withArrow
                openDelay={300}
                position="bottom"
                offset={4}
                withinPortal
              >
                <NavLink
                  to={item.to}
                  end
                  className={classes.tab}
                  aria-current={
                    item.also?.some((p) => (p.endsWith('/') ? pathname.startsWith(p) : pathname === p))
                      ? 'page'
                      : undefined
                  }
                >
                  {item.label}
                </NavLink>
              </Tooltip>
            ))}
          </nav>
        </ScrollArea>
        <Menu position="bottom-end" width={240} shadow="md" withinPortal>
          <Menu.Target>
            <UnstyledButton aria-label="Account menu" className={classes.profile}>
              <Avatar size={34} radius="xl" color="brand" variant="light" />
            </UnstyledButton>
          </Menu.Target>
          <Menu.Dropdown>
            <div className={classes.who}>
              <Text size="sm" fw={700} truncate>
                {user.fullName}
              </Text>
              <Text size="xs" c="gray.6" truncate>
                {user.email}
              </Text>
            </div>
            <Menu.Divider />
            <Menu.Item
              closeMenuOnClick={false}
              leftSection={<MoonIcon />}
              rightSection={<Switch size="sm" checked={dark} onChange={toggleColorScheme} tabIndex={-1} aria-hidden />}
              onClick={toggleColorScheme}
            >
              Dark theme
            </Menu.Item>
            <Menu.Divider />
            <Menu.Item color="red" leftSection={<SignOutIcon />} onClick={handleSignOut}>
              Sign out
            </Menu.Item>
          </Menu.Dropdown>
        </Menu>
      </Group>
      <main className={classes.main}>
        <Outlet />
      </main>
    </>
  )
}
