import './uno-deluxe.css';
import { UnoDeluxeLobby } from './UnoDeluxeLobby';
import { UnoDeluxeTable } from './UnoDeluxeTable';
import { useUnoDeluxeGameController } from './useUnoDeluxeGameController';

export default function UnoDeluxeGame() {
  const game = useUnoDeluxeGameController();

  if (game.matchId) {
    return <UnoDeluxeTable controller={game} />;
  }

  return (
    <UnoDeluxeLobby
      listData={game.listQuery.data}
      isLoading={game.listQuery.isLoading}
      isError={game.listQuery.isError}
      onRetry={() => void game.listQuery.refetch()}
      initialWager={game.initialWager}
      showRules={game.showRules}
      onOpenRules={() => game.setShowRules(true)}
      onCloseRules={() => game.setShowRules(false)}
      onOpenMatch={(id) => {
        game.setInitialWager('');
        game.openMatch(id);
      }}
    />
  );
}
