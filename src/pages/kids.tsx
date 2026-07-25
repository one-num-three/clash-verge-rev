import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded'
import ShieldRoundedIcon from '@mui/icons-material/ShieldRounded'
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Divider,
  FormControlLabel,
  IconButton,
  List,
  ListItem,
  ListItemText,
  Stack,
  Switch,
  TextField,
  Typography,
} from '@mui/material'
import { useLockFn } from 'ahooks'
import { useState, type KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'

import { BasePage } from '@/components/base'
import { useVerge } from '@/hooks/use-verge'
import { showNotice } from '@/services/notice-service'
import { normalizeChildSafetyDomain } from '@/utils/child-safety'

const BUILTIN_CATEGORIES = [
  { key: 'adult', count: 25 },
  { key: 'gambling', count: 25 },
  { key: 'highRisk', count: 25 },
] as const

const KidsPage = () => {
  const { t } = useTranslation()
  const { verge, patchVerge } = useVerge()
  const [domainInput, setDomainInput] = useState('')
  const [busy, setBusy] = useState(false)

  const enabled = verge?.child_safety_enabled ?? false
  const tunEnabled = verge?.enable_tun_mode ?? false
  const customDomains = verge?.child_safety_domains ?? []

  const save = useLockFn(async (patch: Partial<IVergeConfig>) => {
    setBusy(true)
    try {
      await patchVerge(patch)
      showNotice.success(t('kids.feedback.updated'))
    } catch (error) {
      showNotice.error(error)
    } finally {
      setBusy(false)
    }
  })

  const addDomain = useLockFn(async () => {
    const domain = normalizeChildSafetyDomain(domainInput)
    if (!domain) {
      showNotice.error(t('kids.feedback.invalidDomain'))
      return
    }
    if (customDomains.includes(domain)) {
      showNotice.error(t('kids.feedback.duplicateDomain'))
      return
    }

    await save({ child_safety_domains: [...customDomains, domain] })
    setDomainInput('')
  })

  const removeDomain = useLockFn(async (domain: string) => {
    await save({
      child_safety_domains: customDomains.filter((item) => item !== domain),
    })
  })

  const onInputKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault()
      void addDomain()
    }
  }

  return (
    <BasePage title={t('kids.page.title')}>
      <Stack spacing={2} sx={{ maxWidth: 780 }}>
        <Card>
          <CardContent>
            <Stack
              direction={{ xs: 'column', sm: 'row' }}
              spacing={2}
              sx={{
                alignItems: { xs: 'flex-start', sm: 'center' },
                justifyContent: 'space-between',
              }}
            >
              <Stack
                direction="row"
                spacing={1.5}
                sx={{ alignItems: 'center' }}
              >
                <ShieldRoundedIcon color={enabled ? 'success' : 'disabled'} />
                <Box>
                  <Typography variant="h6" sx={{ fontWeight: 700 }}>
                    {t('kids.page.toggleTitle')}
                  </Typography>
                  <Typography color="text.secondary" variant="body2">
                    {enabled
                      ? t('kids.page.enabledDescription')
                      : t('kids.page.disabledDescription')}
                  </Typography>
                </Box>
              </Stack>
              <FormControlLabel
                label={
                  enabled ? t('kids.page.enabled') : t('kids.page.disabled')
                }
                control={
                  <Switch
                    checked={enabled}
                    disabled={busy}
                    color="success"
                    onChange={(_, checked) =>
                      void save({ child_safety_enabled: checked })
                    }
                  />
                }
              />
            </Stack>
          </CardContent>
        </Card>

        {enabled && !tunEnabled && (
          <Alert severity="warning">{t('kids.page.tunWarning')}</Alert>
        )}

        <Card>
          <CardContent>
            <Stack spacing={1.5}>
              <Typography variant="h6" sx={{ fontWeight: 700 }}>
                {t('kids.page.builtinTitle')}
              </Typography>
              <Typography color="text.secondary" variant="body2">
                {t('kids.page.builtinDescription')}
              </Typography>
              <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap' }}>
                {BUILTIN_CATEGORIES.map(({ key, count }) => (
                  <Chip
                    key={key}
                    label={t(`kids.page.categories.${key}`, { count })}
                    variant="outlined"
                  />
                ))}
              </Stack>
            </Stack>
          </CardContent>
        </Card>

        <Card>
          <CardContent>
            <Stack spacing={1.5}>
              <Box>
                <Typography variant="h6" sx={{ fontWeight: 700 }}>
                  {t('kids.page.customTitle')}
                </Typography>
                <Typography color="text.secondary" variant="body2">
                  {t('kids.page.customDescription')}
                </Typography>
              </Box>
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
                <TextField
                  fullWidth
                  size="small"
                  value={domainInput}
                  disabled={busy}
                  label={t('kids.page.domainLabel')}
                  placeholder={t('kids.page.domainPlaceholder')}
                  onChange={(event) => setDomainInput(event.target.value)}
                  onKeyDown={onInputKeyDown}
                />
                <Button
                  variant="contained"
                  disabled={busy || !domainInput.trim()}
                  onClick={() => void addDomain()}
                >
                  {t('kids.page.add')}
                </Button>
              </Stack>
              <Divider />
              {customDomains.length ? (
                <List disablePadding>
                  {customDomains.map((domain) => (
                    <ListItem
                      key={domain}
                      disableGutters
                      secondaryAction={
                        <IconButton
                          edge="end"
                          aria-label={t('kids.page.remove')}
                          disabled={busy}
                          onClick={() => void removeDomain(domain)}
                        >
                          <DeleteOutlineRoundedIcon />
                        </IconButton>
                      }
                    >
                      <ListItemText primary={domain} />
                    </ListItem>
                  ))}
                </List>
              ) : (
                <Typography color="text.secondary" variant="body2">
                  {t('kids.page.empty')}
                </Typography>
              )}
            </Stack>
          </CardContent>
        </Card>
      </Stack>
    </BasePage>
  )
}

export default KidsPage
